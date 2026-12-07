import { formatEth } from '@/lib/money'

export const Eth = ({ value, className, ...rest }: { value: string; className?: string; 'data-testid'?: string }) => <span className={className} {...rest}>{formatEth(value)}</span>
