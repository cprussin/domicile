import { shared } from "../../page/shared";
import { keptGallery } from "../../shells/kept";
import { ShellsPage } from "../../shells/ShellsPage";

export const metadata = shared({
  description:
    "Desktops people have made with Domicile, each shown with the same windows open. Try one, and go back if you don't like it.",
  path: "/shells",
  title: "Shells for Domicile",
});

const Page = async () => <ShellsPage gallery={await keptGallery()} />;

export default Page;
