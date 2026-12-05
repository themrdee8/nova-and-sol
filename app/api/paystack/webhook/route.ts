/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import crypto from "crypto";
import { supabaseAdmin as supabase } from "@/lib/supabaseAdmin";
import { sendReceiptEmail, sendAdminEmail } from "@/lib/email";
// REMOVED: import { getDeliveryFee } from "@/lib/delivery";

export const POST = async (request: Request) => {
  const body = await request.text();

  const signature = request.headers.get("x-paystack-signature");
  if (!signature) {
    return NextResponse.json({ error: "No signature" }, { status: 401 });
  }

  const hash = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY!)
    .update(body)
    .digest("hex");

  if (hash !== signature) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(body);

  if (event.event !== "charge.success") {
    return NextResponse.json({ received: true });
  }

  const data = event.data;
  const reference: string = data.reference;
  const email: string = data.customer.email;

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
    fields.find((f: any) => f.variable_name === name)?.value;

  const userId = get("user_id");
  if (!userId) {
    console.error("Webhook: missing user_id for", reference);
    return NextResponse.json({ error: "User not found" }, { status: 400 });
  }

  const { data: cartItems, error: cartError } = await supabase
    .from("cart_items")
    .select("product_id, quantity, products(name, price)")
    .eq("user_id", userId);

  if (cartError || !cartItems || cartItems.length === 0) {
    console.error("Webhook: cart problem", reference, cartError);
    return NextResponse.json({ error: "Cart Empty" }, { status: 400 });
  }

  // CHANGED: expected total is items only (delivery is paid to the rider)
  const expectedTotal = cartItems.reduce(
    (sum: number, item: any) => sum + item.quantity * item.products.price,
    0,
  );

  // A short payment is refused instead of only logged (compared in whole pesewas)
  if (data.amount < Math.round(expectedTotal * 100)) {
    console.error("Webhook: amount too low, order NOT created", {
      reference,
      paid: data.amount / 100,
      expectedTotal,
    });
    // Return 200 so Paystack doesn't keep retrying. Handle manually in the Paystack dashboard.
    return NextResponse.json({ received: true, flagged: true });
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      user_id: userId,
      reference,
      total_amount: expectedTotal,
      delivery_location: get("delivery_location"),
      delivery_address: get("delivery_address"),
      first_name: get("first_name"),
      last_name: get("last_name"),
      contact: get("contact"),
    })
    .select()
    .single();

  // Unique-reference violation means a parallel retry already created it
  if (orderError?.code === "23505") {
    return NextResponse.json({ received: true, duplicate: true });
  }

  if (orderError || !order) {
    console.error("Webhook: order insert failed", orderError);
    return NextResponse.json({ error: "Order failed" }, { status: 500 });
  }

  const { error: itemsError } = await supabase.from("order_items").insert(
    cartItems.map((item: any) => ({
      order_id: order.id,
      product_id: item.product_id,
      quantity: item.quantity,
      price: item.products.price,
    })),
  );
  if (itemsError) console.error("Webhook: order_items failed", itemsError);

  // Reduce products.quantity for each purchased item (via the SQL function above)
  for (const item of cartItems as any[]) {
    const { error: stockError } = await supabase.rpc("decrement_stock", {
      p_product_id: item.product_id,
      p_qty: item.quantity,
    });
    if (stockError)
      console.error("Stock update failed:", item.product_id, stockError);
  }

  await supabase.from("cart_items").delete().eq("user_id", userId);

  // Emails must never make the webhook fail (that would trigger retries)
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
