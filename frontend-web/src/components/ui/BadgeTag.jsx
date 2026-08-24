import React from 'react';

export default function BadgeTag({ icon: Icon, children, variant = "default" }) {
    const styles = {
        default: "text-gray-200 bg-white/10 border-white/10",
        amber: "bg-[#ffb800]/15 border-[#ffb800]/40 text-[#ffd34d]",
        orange: "text-orange-300 bg-orange-500/10 border-orange-400/20",
        red: "bg-red-500/15 border-red-500/40 text-red-400"
    };

    return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border backdrop-blur-sm ${styles[variant]}`}>
            {Icon && <Icon size={12} className={variant === 'amber' ? "fill-[#ffb800] text-[#ffb800]" : ""} />}
            {children}
        </span>
    );
}