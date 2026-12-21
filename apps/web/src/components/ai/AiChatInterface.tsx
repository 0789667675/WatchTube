import { WatchTubeAssistantPage } from '../../pages/WatchTubeAssistantPage';

export interface AiChatInterfaceProps {
  className?: string;
}

export function AiChatInterface({ className }: AiChatInterfaceProps) {
  return (
    <div className={className}>
      <WatchTubeAssistantPage />
    </div>
  );
}
