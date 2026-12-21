'use client';
import { SupportCenterPage } from '../../../../web/src/pages/support/SupportCenterPage';
import { RequireAuth } from '../../../../web/src/auth/RequireAuth';

export default function SupportPage() {
  return <RequireAuth><SupportCenterPage channelId="" /></RequireAuth>;
}