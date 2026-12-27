import { PageHeader, TabPanel, Tabs } from '../components/ui';
import { navigate } from '../lib/router';
import { FlameStreaksTab } from '../features/flames/FlameStreaks';
import { FlameWalletTab } from '../features/flames/FlameWallet';

/** Flame Rewards: message streaks with friends, and the points, frames and companions they earn. */
export function FlamesPage({ tab: routeTab, sub }: { tab?: string; sub: string[] }) {
  const tab = routeTab === 'wallet' ? 'wallet' : 'flames';
  return (
    <div className="page">
      <PageHeader eyebrow="KEEP THE FIRE GOING" title="Flame Rewards" subtitle="Keep chatting to grow streaks and earn Flame Points." />
      <Tabs idBase="flames" label="Flame Rewards sections" value={tab} onChange={t => navigate(`/friends/${t}`, { replace: true })} tabs={[
        { value: 'flames', label: 'Flame Streaks' },
        { value: 'wallet', label: 'Flame Wallet' },
      ]} />
      <TabPanel idBase="flames" value={tab}>
        {tab === 'flames' ? <FlameStreaksTab /> : <FlameWalletTab sub={sub} />}
      </TabPanel>
    </div>
  );
}
