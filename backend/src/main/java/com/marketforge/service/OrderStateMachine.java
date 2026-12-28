package com.marketforge.service;

import com.marketforge.entity.Order;
import com.marketforge.entity.Order.OrderStatus;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import org.springframework.stereotype.Component;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Explicit finite state machine for {@link Order} lifecycle transitions and authorized actors.
 */
@Component
public class OrderStateMachine {

    public enum ActorType {
        BUYER,
        SELLER,
        ADMIN,
        SYSTEM
    }

    private record TransitionRule(Set<ActorType> allowedActors) {}

    private static final Map<OrderStatus, Map<OrderStatus, TransitionRule>> TRANSITIONS = new EnumMap<>(OrderStatus.class);

    static {
        Map<OrderStatus, TransitionRule> pending = new EnumMap<>(OrderStatus.class);
        pending.put(OrderStatus.IN_PROGRESS, new TransitionRule(EnumSet.of(ActorType.SYSTEM)));
        pending.put(OrderStatus.CANCELLED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.ADMIN, ActorType.SYSTEM)));
        pending.put(OrderStatus.FAILED, new TransitionRule(EnumSet.of(ActorType.SYSTEM)));
        TRANSITIONS.put(OrderStatus.PENDING_PAYMENT, pending);

        Map<OrderStatus, TransitionRule> inProgress = new EnumMap<>(OrderStatus.class);
        inProgress.put(OrderStatus.DELIVERED, new TransitionRule(EnumSet.of(ActorType.SELLER)));
        inProgress.put(OrderStatus.DISPUTED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER)));
        inProgress.put(OrderStatus.CANCELLED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER, ActorType.ADMIN)));
        inProgress.put(OrderStatus.REFUNDED, new TransitionRule(EnumSet.of(ActorType.ADMIN)));
        TRANSITIONS.put(OrderStatus.IN_PROGRESS, inProgress);

        Map<OrderStatus, TransitionRule> delivered = new EnumMap<>(OrderStatus.class);
        delivered.put(OrderStatus.REVISION_REQUESTED, new TransitionRule(EnumSet.of(ActorType.BUYER)));
        delivered.put(OrderStatus.RELEASED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.ADMIN, ActorType.SYSTEM)));
        delivered.put(OrderStatus.DISPUTED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER)));
        delivered.put(OrderStatus.REFUNDED, new TransitionRule(EnumSet.of(ActorType.ADMIN)));
        TRANSITIONS.put(OrderStatus.DELIVERED, delivered);

        Map<OrderStatus, TransitionRule> revisionRequested = new EnumMap<>(OrderStatus.class);
        revisionRequested.put(OrderStatus.DELIVERED, new TransitionRule(EnumSet.of(ActorType.SELLER)));
        revisionRequested.put(OrderStatus.DISPUTED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER)));
        revisionRequested.put(OrderStatus.CANCELLED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER, ActorType.ADMIN)));
        revisionRequested.put(OrderStatus.REFUNDED, new TransitionRule(EnumSet.of(ActorType.ADMIN)));
        TRANSITIONS.put(OrderStatus.REVISION_REQUESTED, revisionRequested);

        Map<OrderStatus, TransitionRule> disputed = new EnumMap<>(OrderStatus.class);
        disputed.put(OrderStatus.RELEASED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER, ActorType.ADMIN)));
        disputed.put(OrderStatus.REFUNDED, new TransitionRule(EnumSet.of(ActorType.BUYER, ActorType.SELLER, ActorType.ADMIN)));
        TRANSITIONS.put(OrderStatus.DISPUTED, disputed);

        Map<OrderStatus, TransitionRule> released = new EnumMap<>(OrderStatus.class);
        released.put(OrderStatus.PAID_OUT, new TransitionRule(EnumSet.of(ActorType.SYSTEM)));
        TRANSITIONS.put(OrderStatus.RELEASED, released);

        TRANSITIONS.put(OrderStatus.PAID_OUT, Map.of());
        TRANSITIONS.put(OrderStatus.REFUNDED, Map.of());
        TRANSITIONS.put(OrderStatus.CANCELLED, Map.of());
        TRANSITIONS.put(OrderStatus.FAILED, Map.of());
    }

    public OrderStatus requireTransition(Order order, OrderStatus targetStatus, ActorType actorType) {
        if (order == null || order.getStatus() == null || targetStatus == null || actorType == null) {
            throw new BusinessException("INVALID_STATE", "Order transition parameters cannot be null");
        }
        OrderStatus current = order.getStatus();
        TransitionRule rule = TRANSITIONS.getOrDefault(current, Map.of()).get(targetStatus);
        if (rule == null) {
            throw new BusinessException("INVALID_STATE",
                    "Transition from " + current + " to " + targetStatus + " is not permitted");
        }
        if (!rule.allowedActors().contains(actorType)) {
            throw new BusinessException("FORBIDDEN",
                    "Actor " + actorType + " is not permitted to transition order from " + current + " to " + targetStatus);
        }
        return current;
    }

    public String formatActor(ActorType actorType, User user) {
        if (actorType == ActorType.SYSTEM) {
            return "SYSTEM";
        }
        if (user == null || user.getId() == null) {
            return actorType.name();
        }
        return actorType.name() + ":" + user.getId();
    }
}
