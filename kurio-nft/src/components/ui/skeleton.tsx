import { cn } from '@/lib/utils'

/** Shimmer definido em index.css; respeita prefers-reduced-motion. */
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('skeleton rounded-md', className)} />
