import type { StudioChannel } from './studioApi';

interface StudioChannelSelectProps {
  channels: StudioChannel[];
  value: string;
  onChange: (channelId: string) => void;
  id?: string;
  disabled?: boolean;
}

export function StudioChannelSelect({ channels, value, onChange, id, disabled }: StudioChannelSelectProps) {
  if (channels.length === 0) {
    return (
      <p id={id} className="text-sm font-medium text-text-muted">
        Create your channel to continue
      </p>
    );
  }
  if (channels.length === 1) {
    const channel = channels[0];
    return (
      <p id={id} className="text-sm font-medium text-text-muted">
        {channel.name} (@{channel.handle.replace(/^@/, '')})
      </p>
    );
  }

  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className="min-h-11 w-full rounded-control border border-border bg-surface-light px-3 py-2 text-sm text-text-primary dark:bg-surface-dark"
    >
      {channels.map((channel) => (
        <option key={channel.id} value={channel.id}>
          {channel.name} (@{channel.handle.replace(/^@/, '')})
        </option>
      ))}
    </select>
  );
}
