import PublicInfoPage, { generatePublicInfoMetadata } from "@/components/public-info-page";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return generatePublicInfoMetadata("about");
}

export default async function Page() {
  return <PublicInfoPage slug="about"/>;
}
