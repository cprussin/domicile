import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { shared } from "../../../page/shared";
import { keptGallery } from "../../../shells/kept";
import { ShellPage } from "../../../shells/ShellPage";

type Props = { params: Promise<{ shell: string }> };

export const generateMetadata = async ({
  params,
}: Props): Promise<Metadata> => {
  const { shell: slug } = await params;
  const { shells } = await keptGallery();
  const shell = shells.find((one) => one.slug === slug);
  return shell === undefined
    ? { robots: { index: false }, title: "Shells" }
    : shared({
        description: shell.about,
        path: `/shells/${slug}`,
        title: `${shell.name}, a shell for Domicile`,
      });
};

const Page = async ({ params }: Props) => {
  const { shell: slug } = await params;
  const gallery = await keptGallery();
  return [...gallery.shells, ...gallery.takenDown].some(
    (one) => one.slug === slug,
  ) ? (
    <ShellPage gallery={gallery} slug={slug} />
  ) : (
    notFound()
  );
};

export default Page;
