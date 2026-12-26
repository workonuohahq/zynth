import PublicInfoPage, { generatePublicInfoMetadata } from "@/components/public-info-page";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return generatePublicInfoMetadata("how-it-works");
}

export default async function Page() {
  return <PublicInfoPage slug="how-it-works"/>;
}
