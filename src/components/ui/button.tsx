import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] text-[12.5px] font-medium',
    'transition-[background-color,border-color,color,box-shadow,transform] duration-150',
    'active:translate-y-px active:scale-[0.98]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]',
    'disabled:pointer-events-none disabled:opacity-45',
    '[&_svg]:size-4 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        default: [
          'bg-[image:linear-gradient(180deg,color-mix(in_srgb,var(--accent)_88%,white),var(--accent))] text-[var(--accent-foreground)]',
          'shadow-[0_1px_0_rgba(255,255,255,0.18)_inset,0_1px_2px_rgba(0,0,0,0.22)]',
          'hover:bg-[image:linear-gradient(180deg,var(--accent-strong),var(--accent))]',
        ].join(' '),
        secondary: [
          'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--foreground)]',
          'shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]',
          'hover:border-[var(--border-strong)] hover:bg-[var(--surface-3)]',
        ].join(' '),
        outline:
          'border border-[var(--border-strong)] bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-2)]',
        ghost:
          'text-[var(--foreground-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]',
        subtle: 'bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]',
        danger: 'bg-[var(--danger)] text-white hover:brightness-108',
        'danger-ghost': 'text-[var(--danger)] hover:bg-[var(--danger-soft)]',
      },
      size: {
        sm: 'h-[26px] gap-1 px-2 text-[11.5px] [&_svg]:size-3.5',
        md: 'h-8 px-3',
        lg: 'h-9 px-4 text-[13px]',
        icon: 'size-8 p-0',
        'icon-sm': 'size-[26px] p-0 [&_svg]:size-3.5',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type = 'button', ...props }, ref) => {
    const Component = asChild ? Slot : 'button';
    return (
      <Component
        ref={ref}
        type={asChild ? undefined : type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
