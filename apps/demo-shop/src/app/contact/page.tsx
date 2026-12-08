import type { Metadata } from 'next';
import { ContactForm } from '@/components/forms';

export const metadata: Metadata = { title: 'Contact us' };

export default function ContactPage() {
  return (
    <div className="container section narrow">
      <h1>Contact us</h1>
      <p>
        Our team in Bend answers every message, Monday to Friday from 8 am to 5 pm Pacific. Email{' '}
        <a href="mailto:help@pinecrest.example">help@pinecrest.example</a> or send us a message below.
      </p>
      <ContactForm />
    </div>
  );
}
