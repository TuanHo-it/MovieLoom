import React from 'react';

export default function BadgeTag({ icon: Icon, children, variant = "default" }) {
    const styles = {
        default: "text-ink-secondary bg-surface-subtle border-line-subtle",
        amber: "bg-brand-soft border-brand-border text-brand-text",
        orange: "text-orange-600 dark:text-orange-300 bg-orange-500/10 border-orange-500/25",
        red: "bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-400"
    };

    return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border backdrop-blur-sm ${styles[variant]}`}>
            {Icon && <Icon size={12} className={variant === 'amber' ? "fill-[#ffb800] text-[#ffb800]" : ""} />}
            {children}
        </span>
    );
}