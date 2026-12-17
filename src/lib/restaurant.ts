// FILE: lib/restaurant.ts
// One place for your restaurant details. Receipts read everything from here.
// Edit the values below; no other file needs to change.

export const RESTAURANT = {
  name: 'KHAASDAAN',
  tagline: 'Karahi  |  Charcoal BBQ  |  Family Dastarkhwan',

  address: 'Main Satiana Road, Near McDonalds, 1122 Office, Faisalabad',
  phone: '+92 301 7952334',
  website: 'www.khaasdaan.com',
  hours: 'Daily 12:00 PM - 1:00 AM',

  // Tax registration shown on the receipt. Leave '' to hide the line.
  ntn: '',

  // Put a black-and-white logo in public/receipt-logo.png, then set this to '/receipt-logo.png'.
  // While it is null the receipt prints the name in a bold text block instead.
  logoSrc: '/receipt-logo.png' as string | null,

  thankYou: 'Thank you for choosing Khaasdaan!',
  feedbackLine: 'Your feedback helps us serve you better.',
};