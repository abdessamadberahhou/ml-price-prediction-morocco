export const cities = new Map([
  ['agadir', 'Agadir'], ['al-hoceima', 'Al Hoceima'], ['azemmour', 'Azemmour'], ['azrou', 'Azrou'],
  ['beni-mellal', 'Béni Mellal'], ['berkane', 'Berkane'], ['berrechid', 'Berrechid'],
  ['bouskoura', 'Bouskoura'], ['bouznika', 'Bouznika'], ['casablanca', 'Casablanca'],
  ['chefchaouen', 'Chefchaouen'], ['dakhla', 'Dakhla'], ['dar-bouazza', 'Dar Bouazza'],
  ['el-jadida', 'El Jadida'], ['errachidia', 'Errachidia'], ['essaouira', 'Essaouira'],
  ['fes', 'Fès'], ['fnideq', 'Fnideq'], ['guelmim', 'Guelmim'], ['had-soualem', 'Had Soualem'],
  ['ifrane', 'Ifrane'], ['kenitra', 'Kénitra'], ['khemisset', 'Khémisset'], ['khenifra', 'Khénifra'],
  ['khouribga', 'Khouribga'], ['ksar-el-kebir', 'Ksar El Kebir'], ['laayoune', 'Laâyoune'],
  ['larache', 'Larache'], ['marrakech', 'Marrakech'], ['martil', 'Martil'], ['meknes', 'Meknès'],
  ['midelt', 'Midelt'], ['mohammedia', 'Mohammedia'], ['nador', 'Nador'], ['oujda', 'Oujda'],
  ['rabat', 'Rabat'], ['safi', 'Safi'], ['sale', 'Salé'], ['sefrou', 'Sefrou'], ['settat', 'Settat'],
  ['sidi-kacem', 'Sidi Kacem'], ['sidi-rahhal', 'Sidi Rahhal'], ['skhirat', 'Skhirat'],
  ['tanger', 'Tanger'], ['taroudant', 'Taroudant'], ['taza', 'Taza'], ['temara', 'Témara'],
  ['tetouan', 'Tétouan'], ['tiznit', 'Tiznit'],
]);
export const districts = new Map([
  ['casablanca', ['Maarif', 'Sidi Moumen', 'Oulfa', 'Californie', 'Racine', 'Belvédère']],
  ['marrakech', ['Guéliz', "M’Hamid"]],
]);

const slug = (city) => city.trim().toLowerCase().replace(/\s+/g, '-');
export const citySlug = (value) => {
  const original = slug(value);
  const unaccented = original.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return cities.has(unaccented) ? unaccented : original;
};
export const cityName = (city) => cities.get(city) ?? city.replaceAll('-', ' ').replace(/(^|\s)\p{L}/gu, (word) => word.toUpperCase());
