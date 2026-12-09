'use client';
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className="p-8"><h1 className="text-xl font-bold">This page is unavailable</h1><button onClick={reset} className="mt-4 rounded-control bg-brand-action px-4 py-2 text-brand-foreground">Try again</button></main>; }
