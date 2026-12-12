import { permanentRedirect } from "next/navigation";

/** The catalogue now lives in the shop (variety → grade → package); keep old links working. */
export default function PortfolioPage() {
  permanentRedirect("/shop");
}
