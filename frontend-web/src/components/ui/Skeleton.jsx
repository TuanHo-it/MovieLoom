import React from 'react';

// Khoi skeleton co ban co hieu ung shimmer
export function Skeleton({ className = '', ...props }) {
  return (
    <div
      className={`skeleton-shimmer rounded-lg ${className}`}
      {...props}
    />
  );
}

export default Skeleton;
