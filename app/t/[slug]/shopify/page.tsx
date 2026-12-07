import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function LegacyShopifyRedirect({
  params,
}: {
  params: { slug: string };
}) {
  redirect(`/t/${params.slug}/crm/integrations`);
}
