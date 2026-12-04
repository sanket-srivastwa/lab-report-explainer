import { Skeleton } from "@/components/ui/skeleton";

export function ReportsLoading() { return <div className="space-y-3"><Skeleton className="h-8 w-48" /><Skeleton className="h-20 w-full" /><Skeleton className="h-64 w-full" /></div>; }
