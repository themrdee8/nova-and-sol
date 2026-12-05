/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// CHANGED: delivery is paid in person, so we only validate the location
const ALLOWED_LOCATIONS = ["Accra", "Tema", "Kumasi"];

export const POST = async (request: Request) => {
  // Identify the user from their Supabase login token (not from the request body)
  const token = request.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) {
    return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  }

  const {
    data: { user },
    error: authError,
  } = await supabaseAdmin.auth.getUser(token);

  if (authError || !user || !user.email) {
    return NextResponse.json({ error: "Invalid session" }, { status: 401 });
  }

  const { deliveryLocation, deliveryAddress, firstName, lastName, contact } =
    await request.json();

  // CHANGED: no fee lookup, just validation
  if (!ALLOWED_LOCATIONS.includes(deliveryLocation)) {
    return NextResponse.json(
      { error: "Invalid delivery location" },
      { status: 400 },
    );
  }
  if (!deliveryAddress || !firstName || !contact) {
    return NextResponse.json(
      { error: "Missing delivery details" },
      { status: 400 },
    );
  }

  // CHANGED: `stock:quantity` aliases products.quantity so it isn't confused
  // with cart_items.quantity
  const { data: cartItems, error: cartError } = await supabaseAdmin
    .from("cart_items")
    .select("quantity, products(name, price, stock:quantity)")
    .eq("user_id", user.id);

  if (cartError || !cartItems || cartItems.length === 0) {
    return NextResponse.json({ error: "Your cart is empty" }, { status: 400 });
  }

  // Stock check BEFORE payment
  const soldOut = cartItems
    .filter((i: any) => i.products.stock < i.quantity)
    .map((i: any) => i.products.name);

  if (soldOut.length > 0) {
    return NextResponse.json(
      { error: `Sorry, no longer available: ${soldOut.join(", ")}` },
      { status: 409 },
    );
  }

  // CHANGED: price is items only (no delivery fee), calculated on the server
  const itemsTotal = cartItems.reduce(
    (sum: number, i: any) => sum + i.quantity * i.products.price,
    0,
  );
  const amountInPesewas = Math.round(itemsTotal * 100);

  const res = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: user.email,
      amount: amountInPesewas,
      currency: "GHS",
      metadata: {
        custom_fields: [
          { display_name: "User ID", variable_name: "user_id", value: user.id },
          {
            display_name: "Delivery Location",
            variable_name: "delivery_location",
            value: deliveryLocation,
          },
          {
            display_name: "Delivery Address",
            variable_name: "delivery_address",
            value: deliveryAddress,
          },
          {
            display_name: "First Name",
            variable_name: "first_name",
            value: firstName,
          },
          {
            display_name: "Last Name",
            variable_name: "last_name",
            value: lastName || "",
          },
          { display_name: "Contact", variable_name: "contact", value: contact },
        ],
      },
    }),
  });

  const json = await res.json();

  if (!res.ok || !json.status) {
    console.error("Paystack initialize failed:", json);
    return NextResponse.json(
      { error: "Could not start payment" },
      { status: 502 },
    );
  }

  return NextResponse.json({
    access_code: json.data.access_code,
    reference: json.data.reference,
    total: itemsTotal,
  });
};
