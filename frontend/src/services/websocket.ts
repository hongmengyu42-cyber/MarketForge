import { Client, IMessage, StompSubscription } from '@stomp/stompjs';
import { useAuthStore } from '@/store';

type MessageCallback = (data: any) => void;
type ConnectionCallback = (connected: boolean) => void;

function resolveBrokerUrl(): string {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  const apiUrl: string = import.meta.env.VITE_API_URL || '';
  if (apiUrl.startsWith('http://') || apiUrl.startsWith('https://')) {
    const origin = apiUrl.replace(/\/api\/v1\/?$/, '').replace(/\/api\/?$/, '');
    const wsOrigin = origin.replace(/^http/, 'ws');
    return `${wsOrigin}/ws-raw`;
  }
  if (typeof window !== 'undefined') {
    const isSecure = window.location.protocol === 'https:';
    const proto = isSecure ? 'wss:' : 'ws:';
    if (window.location.port === '5173') {
      return `${proto}//${window.location.hostname}:8080/ws-raw`;
    }
    return `${proto}//${window.location.host}/ws-raw`;
  }
  return 'ws://localhost:8080/ws-raw';
}

class WebSocketService {
  private client: Client | null = null;
  private connected: boolean = false;
  private token: string | null = null;
  private subscribers: Map<string, Set<MessageCallback>> = new Map();
  private activeSubscriptions: Map<string, StompSubscription> = new Map();
  private connectionListeners: Set<ConnectionCallback> = new Set();

  public isConnected(): boolean {
    return this.connected;
  }

  public onConnectionChange(callback: ConnectionCallback): () => void {
    this.connectionListeners.add(callback);
    callback(this.connected);
    return () => {
      this.connectionListeners.delete(callback);
    };
  }

  private setConnected(value: boolean) {
    if (this.connected === value) return;
    this.connected = value;
    this.connectionListeners.forEach((cb) => cb(value));
  }

  public connect(token: string) {
    if (this.connected && this.token === token) {
      return;
    }

    if (this.client) {
      this.disconnect();
    }

    this.token = token;

    const wsUrl = resolveBrokerUrl();

    try {
      this.client = new Client({
        brokerURL: wsUrl,
        connectHeaders: {
          Authorization: `Bearer ${token}`,
        },
        beforeConnect: () => {
          const latestToken = useAuthStore.getState().token || this.token;
          if (this.client && latestToken) {
            this.token = latestToken;
            this.client.connectHeaders = {
              Authorization: `Bearer ${latestToken}`,
            };
          }
        },
        reconnectDelay: 5000,
        heartbeatIncoming: 10000,
        heartbeatOutgoing: 10000,
      });

      this.client.onConnect = () => {
        this.setConnected(true);
        if (import.meta.env.DEV) {
          console.log('⚡ [WebSocket] Connected to MarketForge STOMP Broker via Native WebSocket');
        }

        // Re-subscribe all registered listeners
        this.subscribers.forEach((_, destination) => {
          if (!this.activeSubscriptions.has(destination)) {
            this.subscribeStomp(destination);
          }
        });
      };

      this.client.onDisconnect = () => {
        this.setConnected(false);
        this.activeSubscriptions.clear();
      };

      this.client.onStompError = (frame) => {
        this.setConnected(false);
        console.warn('⚠️ [WebSocket] STOMP Error:', frame.headers['message']);
      };

      this.client.onWebSocketClose = () => {
        this.setConnected(false);
        this.activeSubscriptions.clear();
      };

      this.client.onWebSocketError = (event) => {
        this.setConnected(false);
        console.warn('⚠️ [WebSocket] WebSocket network notice:', event);
      };

      this.client.activate();
    } catch (err) {
      console.warn('Failed to initialize WebSocket client:', err);
    }
  }

  public disconnect() {
    if (this.client) {
      try {
        this.activeSubscriptions.forEach((sub) => sub.unsubscribe());
        this.activeSubscriptions.clear();
        this.client.deactivate();
      } catch (err) {
        console.warn('Error during WebSocket disconnect:', err);
      }
      this.client = null;
      this.setConnected(false);
      this.token = null;
    }
  }

  public subscribe(destination: string, callback: MessageCallback): () => void {
    if (!this.subscribers.has(destination)) {
      this.subscribers.set(destination, new Set());
    }

    this.subscribers.get(destination)!.add(callback);

    if (this.connected && !this.activeSubscriptions.has(destination)) {
      this.subscribeStomp(destination);
    }

    // Return un-subscriber
    return () => {
      const callbacks = this.subscribers.get(destination);
      if (callbacks) {
        callbacks.delete(callback);
        if (callbacks.size === 0) {
          this.subscribers.delete(destination);
          const sub = this.activeSubscriptions.get(destination);
          if (sub) {
            try {
              sub.unsubscribe();
            } catch {
              // ignore
            }
            this.activeSubscriptions.delete(destination);
          }
        }
      }
    };
  }

  public send(destination: string, body: any) {
    if (this.client && this.connected) {
      try {
        this.client.publish({
          destination,
          body: JSON.stringify(body),
        });
      } catch (err) {
        console.warn('⚠️ [WebSocket] Failed to publish frame:', err);
      }
    }
  }

  private subscribeStomp(destination: string) {
    if (!this.client || !this.connected) return;

    try {
      const sub = this.client.subscribe(destination, (message: IMessage) => {
        try {
          const payload = JSON.parse(message.body);
          const callbacks = this.subscribers.get(destination);
          if (callbacks) {
            callbacks.forEach((cb) => cb(payload));
          }
        } catch {
          const callbacks = this.subscribers.get(destination);
          if (callbacks) {
            callbacks.forEach((cb) => cb(message.body));
          }
        }
      });
      this.activeSubscriptions.set(destination, sub);
    } catch (err) {
      console.warn('Failed to subscribe to destination:', destination, err);
    }
  }
}

export const wsService = new WebSocketService();
