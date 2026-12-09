import type { StudioChannel } from './studioApi';
interface StudioChannelSelectProps { channels: StudioChannel[]; value: string; onChange: (channelId: string) => void; id?: string; disabled?: boolean; }
export function StudioChannelSelect({ channels, value }: StudioChannelSelectProps) {
  const channel = channels.find(item => item.id === value) ?? channels[0];
  return <p className="text-sm font-medium">{channel ? `${channel.name} (@${channel.handle.replace(/^@/, '')})` : 'Create your channel to continue'}</p>;
}
