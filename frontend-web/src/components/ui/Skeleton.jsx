import React from 'react';

/**
 * Base atomic Skeleton component with smooth shimmer effect
 */
export function Skeleton({ className = '', ...props }) {
  return (
    <div
      className={`skeleton-shimmer rounded-lg ${className}`}
      {...props}
    />
  );
}

export default Skeleton;
