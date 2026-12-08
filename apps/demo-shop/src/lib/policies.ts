// Text of the store policies. The return policy is section 7 of the terms; with flaw 8 off it
// also has its own page at /returns.
export const RETURN_POLICY = [
  'You can return unused items in their original packaging within 30 days of delivery for a full refund.',
  'To start a return, use the contact form or email returns@pinecrest.example with your order number. We email you a prepaid return label within one business day.',
  'Refunds go back to your original payment method within 5 business days of the return reaching our workshop. Cast iron and enamel items that have been used can be exchanged, but not refunded.',
];

export const TERMS_SECTIONS: { title: string; body: string[] }[] = [
  {
    title: 'Who we are',
    body: ['Pinecrest Supply Co. ("Pinecrest", "we") sells outdoor equipment online from our workshop in Bend, Oregon. These terms apply to every order placed on this website.'],
  },
  {
    title: 'Orders',
    body: ['An order is accepted when we send the shipping confirmation. We may cancel an order if an item is out of stock or the price shown was clearly wrong; you will not be charged for cancelled items.'],
  },
  {
    title: 'Prices and payment',
    body: ['Prices are in US dollars and include sales tax where required. Payment is taken when your order ships.'],
  },
  {
    title: 'Shipping',
    body: ['Standard shipping takes 4–6 business days and is free on orders over $75. Express shipping takes 1–2 business days.'],
  },
  {
    title: 'Warranty',
    body: ['Our cast iron cookware has a lifetime warranty against cracks and warping. Other items are covered for two years against defects in materials and workmanship.'],
  },
  {
    title: 'Your account',
    body: ['Keep your password private. You are responsible for orders placed with your account until you tell us it has been compromised.'],
  },
  { title: 'Returns and refunds', body: RETURN_POLICY },
  {
    title: 'Privacy',
    body: ['We only use your details to fulfil your order and, if you opt in, to send our newsletter. We never sell personal data.'],
  },
  {
    title: 'Changes to these terms',
    body: ['We may update these terms from time to time. The version in force when you place an order applies to that order.'],
  },
];
