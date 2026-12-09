'use client';
import { ProfilePage } from '../../../../web/src/pages/ProfilePage';
import { RequireAuth } from '../../../../web/src/auth/RequireAuth';
export default function Page() { return <RequireAuth><ProfilePage /></RequireAuth>; }
