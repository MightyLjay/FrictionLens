import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Shipping and delivery' };

export default function ShippingInfoPage() {
  return (
    <div className="container section narrow prose">
      <h1>Shipping and delivery</h1>
      <table className="info-table">
        <caption className="sr-only">Shipping options</caption>
        <thead>
          <tr>
            <th scope="col">Option</th>
            <th scope="col">Delivery time</th>
            <th scope="col">Cost</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Standard</td>
            <td>4–6 business days</td>
            <td>$6.00, free on orders over $75</td>
          </tr>
          <tr>
            <td>Express</td>
            <td>1–2 business days</td>
            <td>$14.00</td>
          </tr>
        </tbody>
      </table>
      <p>Orders leave our workshop within two business days. You get a tracking link by email as soon as your parcel ships.</p>
    </div>
  );
}
