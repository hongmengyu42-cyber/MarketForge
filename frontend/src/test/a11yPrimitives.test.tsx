import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, Badge, Card, EmptyState, Skeleton, Avatar, Modal } from '@/components/ui';

describe('Shared UI & Accessibility Primitives', () => {
  it('Button defaults to type="button" and forwards variant classes', () => {
    render(<Button variant="secondary">Cancel</Button>);
    const btn = screen.getByRole('button', { name: 'Cancel' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn.className).toContain('btn-secondary');
  });

  it('Card, Badge, EmptyState, Skeleton, and Avatar render cleanly', () => {
    render(
      <Card>
        <Badge variant="yellow">Refund pending</Badge>
        <Avatar name="Maya Lin" />
        <Skeleton data-testid="skel" />
        <EmptyState title="No orders yet" description="Orders will appear here." />
      </Card>,
    );
    expect(screen.getByText('Refund pending')).toBeInTheDocument();
    expect(screen.getByLabelText('Maya Lin')).toHaveTextContent('ML');
    expect(screen.getByTestId('skel')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('No orders yet')).toBeInTheDocument();
  });

  it('Modal renders accessible Radix dialog with title, description, and closes on Escape', async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(
      <Modal
        open={true}
        onOpenChange={onOpenChange}
        title="Confirm Action"
        description="Please provide a reason."
      >
        <p>Modal body</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Confirm Action' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Please provide a reason.')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
