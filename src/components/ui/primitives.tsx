import * as React from "react";
import { cn } from "@/lib/utils";
import { STATUS_META, type TicketStatus } from "@/lib/constants";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[#111827]/8 bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)]",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pb-3", className)} {...props} />;
}

export function CardTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-sm font-medium tracking-normal text-[#111827]", className)}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-0", className)} {...props} />;
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  ...props
}: ButtonProps) {
  const variants = {
    primary:
      "bg-[#111827] text-white hover:bg-[#1f2937] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]",
    secondary:
      "bg-[#f59e0b] text-[#111827] hover:bg-[#fbbf24] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]",
    outline:
      "border border-[#111827]/12 bg-white text-[#111827] hover:bg-[#eceff4]",
    danger: "bg-[#dc2626] text-white hover:bg-[#b91c1c]",
    ghost: "text-[#4b5565] hover:bg-[#eceff4] hover:text-[#111827]",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs rounded-lg",
    md: "h-9 px-4 text-sm rounded-lg",
    lg: "h-11 px-5 text-sm rounded-lg",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b]/60",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-9 w-full rounded-lg border border-[#111827]/12 bg-white px-3 py-1.5 text-sm text-[#111827] placeholder:text-[#6b7487] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#f59e0b]/40 focus:border-[#f59e0b] disabled:bg-[#eceff4]",
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-9 w-full rounded-lg border border-[#111827]/12 bg-white px-3 py-1.5 text-sm text-[#111827] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#f59e0b]/40 focus:border-[#f59e0b] disabled:bg-[#eceff4]",
        className
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-[84px] w-full rounded-lg border border-[#111827]/12 bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#6b7487] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[#f59e0b]/40 focus:border-[#f59e0b] disabled:bg-[#eceff4]",
        className
      )}
      {...props}
    />
  );
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.PENDING;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
        meta.badgeClass
      )}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: meta.mapColor }}
      />
      {meta.label}
    </span>
  );
}

/**
 * Calm inline status indicator without bordered pill chrome for dense admin tables.
 */
export function StatusDot({
  status,
  short = true,
}: {
  status: TicketStatus | "NORMAL";
  short?: boolean;
}) {
  if (status === "NORMAL") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#4b5565]">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#16a34a]" />
        Normal
      </span>
    );
  }
  const meta = STATUS_META[status] ?? STATUS_META.PENDING;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[#4b5565]">
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: meta.mapColor }}
      />
      {short ? meta.shortLabel : meta.label}
    </span>
  );
}

/**
 * Signature component: 6px beacon status dot paired with monospaced tabular identifier.
 */
export function BeaconCode({
  code,
  status = "NORMAL",
}: {
  code: string;
  status?: string;
}) {
  const color =
    status === "NORMAL" || status === "RESOLVED"
      ? "#16a34a"
      : STATUS_META[status as TicketStatus]?.mapColor ?? "#6b7487";

  return (
    <span className="inline-flex items-center gap-2 font-mono text-xs font-medium tabular-nums text-[#111827]">
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      {code}
    </span>
  );
}
