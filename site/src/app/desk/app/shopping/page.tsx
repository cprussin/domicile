import type { Metadata } from "next";

import { Shopping } from "../../../../desk/Shopping";
import { Accent } from "../../../../page/Accent";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
  title: "Shopping list",
};

/** The page the desk's pretend agent works in, beside the agents chapter. */
const ShoppingPage = () => (
  <Accent product="domicile">
    <Shopping />
  </Accent>
);

export default ShoppingPage;
