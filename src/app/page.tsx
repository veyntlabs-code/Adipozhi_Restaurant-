import { HomePage } from '@/components/HomePage';
import { readMenuData } from '@/lib/menuStore';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const menuData = await readMenuData();
  const categoryCount = menuData.categories.filter((c) => c.id !== 'all').length;

  return <HomePage categoryCount={categoryCount} />;
}
