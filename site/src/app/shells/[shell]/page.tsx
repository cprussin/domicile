import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { shared } from "../../../page/shared";
import { loadGallery } from "../../../shells/load";
import { ShellPage } from "../../../shells/ShellPage";

type Props = { params: Promise<{ shell: string }> };

/** Checks npm and the listings again after ten minutes. */
export const revalidate = 600;

/** None at build time: each is made when first asked for, then kept. */
export const generateStaticParams = () => [];

export const generateMetadata = async ({
  params,
}: Props): Promise<Metadata> => {
  const { shell: slug } = await params;
  const { shells } = await loadGallery();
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
  const gallery = await loadGallery();
  return [...gallery.shells, ...gallery.takenDown].some(
    (one) => one.slug === slug,
  ) ? (
    <ShellPage gallery={gallery} slug={slug} />
  ) : (
    notFound()
  );
};

export default Page;
