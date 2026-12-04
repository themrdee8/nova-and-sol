/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import crypto from "crypto";
// import { supabaseClient } from "@/lib/supabaseClient";
import { createClient } from "@supabase/supabase-js";
import { sendReceiptEmail, sendAdminEmail } from "@/lib/email";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export const POST = async (request: Request) => {
  const body = await request.text();

  const signature = request.headers.get("x-paystack-signature");
  if (!signature) {
    return NextResponse.json({ error: "No signature" }, { status: 401 });
  }

  // Verify Paystack signature
  const hash = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!)
    .update(body)
    .digest("hex");

  if (hash !== signature) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(body);

  // Only successful charges necessary
  if (event.event !== "charge.success") {
    return NextResponse.json({ received: true });
  }

  const data = event.data;

  const reference: string = data.reference;
  const paidAmount = data.amount / 100;
  const email = data.customer.email;

  // Idempotency: Paystack retries webhooks
  const { data: existing } = await supabase
    .from("orders")
    .select("id")
    .eq("reference", reference)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  const fields = data.metadata?.custom_fields || [];
  const get = (name: string) =>
    fields.find((field: any) => field.variable_name === name)?.value;

  const userId = get("user_id");
  if (!userId) {
    console.error("Webhook: missing user_id for", reference);
    return NextResponse.json({ error: "User not found" }, { status: 400 });
  }

  // Get cart items
  const { data: cartItems, error: cartError } = await supabase
    .from("cart_items")
    .select("product_id, quantity, products(name, price)")
    .eq("user_id", userId);

  if (cartError || !cartItems || cartItems.length === 0) {
    console.error("Webhook: cart problem", reference, cartError);
    return NextResponse.json({ error: "Cart Empty" }, { status: 400 });
  }

  const total = cartItems.reduce(
    (sum: number, item: any) => sum + item.quantity * item.products.price,
    0,
  );

  if (Math.abs(total - paidAmount) > 0.01) {
    console.error("Webhook: amount mismatch", { reference, total, paidAmount });
  }

  // create order
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      user_id: userId,
      reference,
      total_amount: total,
      delivery_location: get("delivery_location"),
      delivery_address: get("delivery_address"),
      first_name: get("first_name"),
      last_name: get("last_name"),
      contact: get("contact"),
    })
    .select()
    .single();

  if (orderError || !order) {
    console.error("Webhook: order insert failed", orderError);
    return NextResponse.json({ error: "Order failed" }, { status: 500 });
  }

  // create order items
  const { error: itemsError } = await supabase.from("order_items").insert(
    cartItems.map((item: any) => ({
      order_id: order.id,
      product_id: item.product_id,
      quantity: item.quantity,
      price: item.products.price,
    })),
  );
  if (itemsError) console.error("Webhook: order_items failed", itemsError);

  // await supabase.from("order_items").insert(orderItems);

  // clear cart
  await supabase.from("cart_items").delete().eq("user_id", userId);

  // send emails
  try {
    await sendReceiptEmail({ to: email, order, items: cartItems });
  } catch (e) {
    console.error("Receipt email failed:", e);
  }
  try {
    await sendAdminEmail({ order, items: cartItems, userEmail: email });
  } catch (e) {
    console.error("Admin email failed:", e);
  }

  return NextResponse.json({ success: true, orderId: order.id });
};
