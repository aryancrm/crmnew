// A new order, as designed on the canvas (artboard "NewOrder") in the old CRM's look: who it is
// for, the medicines (search to add one; its stock by warehouse and what is coming; tap the
// price being given; a lower price says how much and why), payment and address, a note, the
// total, and what Management will see. A MedRep's order is always his own; Dispatch decides how
// it goes out.
// Its parts are in ./order-form/ (15 Dec 2026): state.tsx keeps the form, one file per part.
import { CARD, PageState } from "../ui";
import { CustomerSection } from "./order-form/customer";
import { DeliverySection } from "./order-form/delivery";
import { CustomerDialogs, OrderDialogs } from "./order-form/dialogs";
import { DocumentsPart } from "./order-form/documents";
import { GeneralPart } from "./order-form/general";
import { FormSection } from "./order-form/kit";
import { MedicinesSection } from "./order-form/medicines";
import { ReviewPart } from "./order-form/review";
import { type OrderNewProps, orderView, useOrderForm } from "./order-form/state";
import { OrderTop } from "./order-form/top";
import { Link } from "react-router-dom";

export function OrderNew(props: OrderNewProps) {
  const a = useOrderForm(props);
  const { catalogue, changing, fix, fixId, fixing, management, me, sentBack, stock } = a;
  if (fixId && !fixing.data) return <PageState query={fixing} what="the order" />;
  // PAP brings orders by a guarantee letter, from its PAP case (Aryan, 29 Nov: "Fhaye can't place
  // orders: she is only a way to bring letter orders"): the form isn't offered (the API refuses a
  // plain order too). Fixing her letter order sent back stays.
  if (!fixId && !management && me?.role === "medrep" && me.channel?.code === "PAP")
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-700 shadow-2xs">
        PAP brings orders by a guarantee letter: start a PAP case.{" "}
        <Link to="/pap?new=1" className="font-semibold text-emerald-700 hover:underline">
          New PAP case
        </Link>
      </div>
    );
  if (changing && changing.status !== "pending_approval")
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        {changing.code} isn't waiting for Management: it is {changing.statusLabel.toLowerCase()}{" "}
        now.{" "}
        <Link
          to={`/orders/${changing.id}`}
          className="font-semibold text-emerald-700 hover:underline"
        >
          Open the order
        </Link>
      </div>
    );
  if (sentBack && sentBack.status !== "draft")
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
        {sentBack.code} isn't waiting for a fix: it is {sentBack.statusLabel.toLowerCase()} now.{" "}
        <Link
          to={`/orders/${sentBack.id}`}
          className="font-semibold text-emerald-700 hover:underline"
        >
          Open the order
        </Link>
      </div>
    );
  if (!catalogue.data || !stock.data)
    return <PageState query={catalogue.data ? stock : catalogue} what="the medicines" />;
  const f = { ...a, ...orderView(a) };
  a.marking.current = f.markMissing;
  const { formRef, submit } = f;
  return (
    <>
    <form ref={formRef} onSubmit={submit} data-no-draft className="lofi mx-auto flex max-w-screen-2xl flex-col gap-4 pb-4">
      <OrderTop f={f} />

      {/* One card in five parts, in the order the developer set (15 Dec): who it is for, where it
          goes, what comes with it, what is ordered, then the terms and placing it. */}
      <div className={`${CARD} flex flex-col gap-6 p-4 sm:p-6`}>
        <FormSection title="Customer Details">
          <CustomerSection f={f} />
        </FormSection>
        {(!f.handsToPap || f.fulfilment === "deliver") && (
          <FormSection title="Delivery Address">
            <DeliverySection f={f} show="address" />
          </FormSection>
        )}
        <FormSection title="Attachments">
          <DocumentsPart f={f} />
        </FormSection>
        <FormSection title="Order Details">
          <MedicinesSection f={f} />
          <GeneralPart f={f} />
          <DeliverySection f={f} show="order" />
        </FormSection>
        <FormSection title="Terms and Conditions">
          <DeliverySection f={f} show="terms" />
          <ReviewPart f={f} />
        </FormSection>
      </div>

      <OrderDialogs f={f} />

    </form>
      <CustomerDialogs f={f} />
    </>
  );
}
