import { RequireAuth } from '../auth/RequireAuth';
import { WatchTubeAssistantPage } from './WatchTubeAssistantPage';

export function AiChatPage() {
  return (
    <RequireAuth>
      <WatchTubeAssistantPage />
    </RequireAuth>
  );
}
