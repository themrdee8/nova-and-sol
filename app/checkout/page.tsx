/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useAuth } from "@/context/AuthContext";
import { useEffect, useState } from "react";
import { getCartItems } from "@/lib/cartService";
import Navbar from "@/components/Navbar";
import Button from "@/components/Button";
import toast from "react-hot-toast";
import { SpinnerCustom } from "@/components/ui/spinner";
import { useRouter } from "next/navigation";
// NEW: needed to send the login token to the server
import { supabaseClient } from "@/lib/supabaseClient";
// REMOVED: import { getDeliveryFee } from "@/lib/delivery";

const CheckoutPage = () => {
  const { user } = useAuth();
  const router = useRouter();

  const [deliveryLocation, setDeliveryLocation] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);

  const [cartItems, setCartItems] = useState<any[]>([]);
  // `total` is for display only; the server calculates the real price
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!user) return;

    const loadCart = async () => {
      const items = await getCartItems(user.id);
      setCartItems(items || []);

      const sum = items.reduce(
        (account: number, item: any) =>
          account + item.quantity * item.products.price,
        0,
      );

      setTotal(sum);
    };

    loadCart();
  }, [user]);

  // Paystack
  const handlePayment = async () => {
    try {
      if (!user) throw new Error("User not logged in");
      if (!user.email) throw new Error("User email missing");
      if (!deliveryLocation || !deliveryAddress)
        throw new Error("Missing delivery info");
      if (!firstName || !contact)
        throw new Error("Missing first name and contact info");
      if (!total || total <= 0) throw new Error("Cart total invalid");

      // REMOVED: NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY check. The server now starts
      // the transaction, so the public key isn't needed in the browser.

      setLoading(true);

      // NEW: get the login token so the server knows who is paying
      const {
        data: { session },
      } = await supabaseClient.auth.getSession();
      if (!session) throw new Error("Please log in again");

      // NEW: server checks stock, calculates the price and initializes the payment
      const res = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          deliveryLocation,
          deliveryAddress,
          firstName,
          lastName,
          contact,
        }),
      });

      const init = await res.json();
      if (!res.ok) throw new Error(init.error || "Could not start payment");

      const Paystack = (await import("@paystack/inline-js")).default;
      const paystack = new Paystack();

      // CHANGED: resumes the server-created transaction instead of
      // newTransaction({ key, email, amount, metadata }), so the price can't be tampered with
      paystack.resumeTransaction(init.access_code, {
        onSuccess: (transaction: any) => {
          router.push(
            `/success?reference=${transaction.reference}&total=${init.total}`,
          );
        },

        onCancel: () => {
          setLoading(false);
        },

        onError: (error: any) => {
          console.error("Paystack error:", error);
          // CHANGED: toast instead of alert("Payment failed. Check console.")
          toast.error("Payment failed. Please try again.");
          setLoading(false);
        },
      });
    } catch (error) {
      console.error("Checkout error:", error);
      toast.error(error instanceof Error ? error.message : "Checkout failed");
      setLoading(false);
    }

    // REMOVED: the unused confirmOrder function (it was never called and
    // posted to the webhook route, which would always fail the signature check)
  };

  if (loading) return <SpinnerCustom />;

  return (
    <div>
      <Navbar />

      <div className="pt-20 px-4 grid grid-cols-1 font-Eb text-[18px]">
        <div>
          <p className="text-[22px] font-semibold uppercase pb-2">Delivery</p>
        </div>
        <select
          value={deliveryLocation}
          onChange={(e) => setDeliveryLocation(e.target.value)}
          className="border w-full h-12 rounded-lg mb-4 px-1"
        >
          <option value="">Select location</option>
          <option value="Accra">Accra</option>
          <option value="Tema">Tema</option>
          <option value="Kumasi">Kumasi</option>
        </select>

        <input
          type="text"
          placeholder="First Name"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          className="border w-full h-12 rounded-lg mb-4 p-2"
        />

        <input
          type="text"
          placeholder="Last Name (Optional)"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          className="border w-full h-12 rounded-lg mb-4 p-2"
        />

        <input
          type="text"
          placeholder="Contact"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          className="border w-full h-12 rounded-lg mb-4 p-2"
        />

        <input
          type="text"
          placeholder="Delivery address"
          value={deliveryAddress}
          onChange={(e) => setDeliveryAddress(e.target.value)}
          className="border w-full h-12 rounded-lg mb-4 p-2"
        />

        <p className="mb-2 uppercase">Total: GHS {total}</p>

        {/* CHANGED: clarifies that delivery is paid in person */}
        <p className="uppercase text-[15px]">
          ( Delivery fee is not included. It ranges from ¢35 - ¢40 for orders in
          Accra and Tema and ¢50 for orders outside Accra, and is paid directly
          to the delivery person on arrival )
        </p>

        <p className="uppercase text-[15px]">
          ( Delivery goes out on Fridays )
        </p>

        <Button
          name="Pay Now"
          styles="grid px-10 py-2"
          onclick={handlePayment}
        />
      </div>
    </div>
  );
};

export default CheckoutPage;
