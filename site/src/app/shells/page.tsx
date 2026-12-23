import { shared } from "../../page/shared";
import { loadGallery } from "../../shells/load";
import { ShellsPage } from "../../shells/ShellsPage";

/** Checks npm and the listings again after ten minutes. */
export const revalidate = 600;

export const metadata = shared({
  description:
    "Desktops people have made with Domicile, each shown with the same windows open. Try one, and go back if you don't like it.",
  path: "/shells",
  title: "Shells for Domicile",
});

const Page = async () => <ShellsPage gallery={await loadGallery()} />;

export default Page;
