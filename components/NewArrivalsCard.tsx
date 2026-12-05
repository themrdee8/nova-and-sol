import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { addToCart } from "@/lib/cartService";
import Image, { StaticImageData } from "next/image";
import Link from "next/link";
import toast from "react-hot-toast";

interface NewArrivalsCardProps {
  id: string;
  name: string;
  price: number;
  imageUrl: StaticImageData | string;
  category: string;
  slug: string;
  // NEW: products.quantity from Supabase (0 = sold out).
  // Optional so existing usages don't break until the parent passes it.
  quantity?: number;
}

const NewArrivalsCard = ({ ...props }: NewArrivalsCardProps) => {
  const { user, openAuthModal } = useAuth();
  const { refreshCart } = useCart();

  // NEW: sold out when quantity is 0 or less
  const soldOut = props.quantity !== undefined && props.quantity <= 0;

  const handleAddToCart = async () => {
    // NEW: guard in case the click gets through
    if (soldOut) return;

    if (!user) {
      openAuthModal();
      return;
    }

    try {
      const result = await addToCart(user.id, props.id);

      // CHANGED: handles the new "soldout" action instead of showing "Already in cart"
      if (result.action === "soldout") {
        toast.error("Sorry, this item is sold out");
        return;
      }

      toast.success(
        result.action === "added" ? "Product added to cart" : "Already in cart",
      );
      refreshCart();
    } catch (error) {
      console.error(error);
      toast.error("Failed to add product to cart");
    }
  };

  return (
    <div className="p-0">
      <Link href={`/category/${props.category}/${props.slug}`}>
        <div className="relative inline-block">
          <Image
            src={props.imageUrl}
            alt={props.name}
            width={700}
            height={20}
            className="h-[300px]"
          />

          {/* NEW: sold-out banner across the image */}
          {soldOut && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
              <span className="-rotate-12 border border-white px-3 py-1 font-Eb text-[14px] uppercase tracking-widest text-white">
                Sold out
              </span>
            </div>
          )}
        </div>
      </Link>
      <div className="grid grid-cols-1 pt-1 pb-4 font-Eb text-[11px] uppercase">
        <p>{props.name}</p>
        <p>gh¢ {props.price}</p>
        {/* CHANGED: disabled look and different text when sold out */}
        <p
          onClick={handleAddToCart}
          className={`my-2 underline-offset-4 underline ${
            soldOut ? "cursor-not-allowed opacity-50" : "cursor-pointer"
          }`}
        >
          {soldOut ? "Sold out" : "Add to cart"}
        </p>
      </div>
    </div>
  );
};

export default NewArrivalsCard;
