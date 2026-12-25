import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isShowcase, SHOWCASE } from "../../../../desk/showcase-names";
import { TryShowcaseBoot } from "../../../../desk/TryShowcaseBoot";

type Params = { shell: string };

export const dynamicParams = false;

export const generateStaticParams = (): Params[] =>
  SHOWCASE.map((shell) => ({ shell }));

/** Not for search: a desktop to play with, not words to find. */
export const generateMetadata = async ({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> => {
  const { shell } = await params;
  return {
    robots: { follow: false, index: false },
    title: `Try ${shell.charAt(0).toUpperCase()}${shell.slice(1)}`,
  };
};

/** A desktop made on Domicile, to try: the Build chapter shows it in a frame. */
const TryPage = async ({ params }: { params: Promise<Params> }) => {
  const { shell } = await params;
  return isShowcase(shell) ? <TryShowcaseBoot showcase={shell} /> : notFound();
};

export default TryPage;
