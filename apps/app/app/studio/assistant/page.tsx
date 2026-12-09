'use client';
import { useState, type FormEvent } from 'react';
import { apiClient, getApiErrorMessage } from '../../../../web/src/api/apiClient';
import type { CreatorAssistantResult } from '@watchtube/ai/contracts';
export default function CreatorAssistant() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<CreatorAssistantResult | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault(); setPending(true); setMessage(''); setResult(null);
    try {
      const {data} = await apiClient.post<CreatorAssistantResult>('/api/v1/ai/creator-assistant', {title,description,consentToExternalProcessing:consent});
      setResult(data);
      if (data.status === 'unavailable') setMessage('AI assistance is not available. Your content has not changed.');
    } catch(error) { setMessage(getApiErrorMessage(error,'Creator assistance is unavailable.')); }
    finally { setPending(false); }
  }
  return <section className="max-w-3xl"><h1 className="text-2xl font-bold">Creator assistant</h1><p className="mt-2 text-sm text-text-muted">Optional suggestions for your title and description. Review and edit suggestions before using them.</p>
    <form onSubmit={submit} className="mt-6 space-y-4">
      <label className="block text-sm">Title<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark" /></label>
      <label className="block text-sm">Description<textarea maxLength={4000} rows={5} value={description} onChange={e=>setDescription(e.target.value)} className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark" /></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-1" />I agree to send this text to a configured AI provider for this request. Do not include private information.</label>
      <button disabled={pending || !consent} className="rounded-control bg-brand-action px-4 py-2 font-semibold text-brand-foreground disabled:opacity-50">{pending ? 'Requesting suggestions…' : 'Suggest improvements'}</button>
    </form>
    {message && <p role="status" className="mt-4 text-sm">{message}</p>}
    {result?.status === 'suggestions' && <section className="mt-6 space-y-4"><h2 className="font-semibold">AI suggestions · review required</h2>{result.suggestions.titles.map((suggestion,index)=><label key={index} className="block text-sm">Title option {index+1}<input defaultValue={suggestion} className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark" /></label>)}<label className="block text-sm">Description<textarea defaultValue={result.suggestions.description} rows={5} className="mt-1 w-full rounded-control border border-border bg-surface-light p-3 dark:bg-surface-dark" /></label><p className="text-sm text-text-muted">Copy your edited suggestions into the video editor when ready. Nothing is published here.</p></section>}
  </section>;
}
