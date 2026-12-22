/** An act's name as it stands in addresses and file names: "Guns N' Roses" -> guns-n-roses. */
export const slug = (n: string) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
