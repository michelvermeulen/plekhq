// Fêtes du jour : calendrier traditionnel des prénoms (celui des calendriers de La Poste), une fête par jour,
// avec les fêtes religieuses et civiles quand le calendrier en donne une à la place d'un prénom.
//
// Liste reprise de William-De71/gladys-fete-du-jour (src/days.js, licence Apache 2.0), elle-même dérivée de
// monsieurm/scriptable-fete-du-jour (licence MIT) et corrigée d'après Wikipédia et le calendrier liturgique.
// Licence et mentions : third_party/gladys-fete-du-jour/.
import { frenchHolidays } from './calendar.js';

// prettier-ignore
export const CALENDAR = [
  // January
  [
    { feast: "Jour de l'An" }, 'Basile', 'Geneviève', 'Odilon', 'Édouard', 'Mélaine', 'Raymond',
    'Lucien', 'Alix', 'Guillaume', 'Pauline', 'Tatiana', 'Yvette', 'Nina', 'Rémi', 'Marcel',
    'Roseline', 'Prisca', 'Marius', 'Sébastien', 'Agnès', 'Vincent', 'Barnard',
    'François de Sales', { feast: 'Conversion de Paul' }, 'Paule', 'Angèle', "Thomas d'Aquin",
    'Gildas', 'Martine', 'Marcelle',
  ],
  // February
  [
    'Ella', { feast: 'Présentation du Seigneur' }, 'Blaise', 'Véronique', 'Agathe', 'Gaston',
    'Eugénie', 'Jacqueline', 'Apolline', 'Arnaud', { feast: 'Notre-Dame de Lourdes' }, 'Félix',
    'Béatrice', 'Valentin', 'Claude', 'Julienne', 'Alexis', 'Bernadette', 'Gabin', 'Aimée',
    'Pierre Damien', 'Isabelle', 'Lazare', 'Modeste', 'Roméo', 'Nestor', 'Honorine', 'Romain',
    'Auguste',
  ],
  // March
  [
    'Aubin', 'Charles le Bon', 'Guénolé', 'Casimir', 'Olive', 'Colette', 'Félicité',
    'Jean de Dieu', 'Françoise', 'Vivien', 'Rosine', 'Justine', 'Rodrigue', 'Mathilde', 'Louise',
    'Bénédicte', 'Patrice', 'Cyrille', 'Joseph', 'Herbert', 'Clémence', 'Léa', 'Victorien',
    'Karine', { feast: 'Annonciation', name: 'Humbert' }, 'Larissa', 'Habib', 'Gontran',
    'Gwladys', 'Amédée', 'Benjamin',
  ],
  // April
  [
    'Hugues', 'Sandrine', 'Richard', 'Isidore', 'Irène', 'Marcellin', 'Jean-Baptiste de la Salle',
    'Julie', 'Gautier', 'Fulbert', 'Stanislas', 'Jules', 'Ida', 'Maxime', 'Paterne',
    'Benoît-Joseph', 'Anicet', 'Parfait', 'Emma', 'Odette', 'Anselme', 'Alexandre', 'Georges',
    'Fidèle', 'Marc', 'Alida', 'Zita', 'Valérie', 'Catherine de Sienne', 'Robert',
  ],
  // May
  [
    { feast: 'Fête du Travail', name: 'Joseph' }, 'Boris', 'Philippe', 'Sylvain', 'Judith',
    'Prudence', 'Gisèle', { feast: 'Victoire 1945', name: 'Désiré' }, 'Pacôme', 'Solange',
    'Estelle', 'Achille', 'Rolande', 'Matthias', 'Denise', 'Honoré', 'Pascal', 'Éric', 'Yves',
    'Bernardin', 'Constantin', 'Émile', 'Didier', 'Donatien', 'Sophie', 'Bérenger', 'Augustin',
    'Germain', 'Aymar', 'Ferdinand', 'Pétronille',
  ],
  // June
  [
    'Justin', 'Blandine', 'Kévin', 'Clotilde', 'Igor', 'Norbert', 'Gilbert', 'Médard', 'Diane',
    'Landry', 'Barnabé', 'Guy', 'Antoine de Padoue', 'Élisée', 'Germaine', 'Jean-François Régis',
    'Hervé', 'Léonce', 'Romuald', 'Silvère', 'Gonzague', 'Alban', 'Audrey', 'Jean-Baptiste',
    'Prosper', 'Anthelme', 'Fernand', 'Irénée', 'Pierre', 'Martial',
  ],
  // July
  [
    'Thierry', 'Martinien', 'Thomas', 'Florent', 'Antoine', 'Mariette', 'Raoul', 'Thibault',
    'Amandine', 'Ulrich', 'Benoît', 'Olivier', 'Henri',
    { feast: 'Fête nationale', name: 'Camille' }, 'Donald',
    { feast: 'Notre-Dame du Mont-Carmel' }, 'Charlotte', 'Frédéric', 'Arsène', 'Marina', 'Victor',
    'Marie-Madeleine', 'Brigitte', 'Christine', 'Jacques', 'Anne', 'Nathalie', 'Samson', 'Marthe',
    'Juliette', 'Ignace de Loyola',
  ],
  // August
  [
    'Alphonse', 'Julien Eymard', 'Lydie', 'Jean-Marie Vianney', 'Abel',
    { feast: 'Transfiguration' }, 'Gaétan', 'Dominique', 'Amour', 'Laurent', 'Claire', 'Clarisse',
    'Hippolyte', 'Évrard', { feast: 'Assomption', name: 'Marie' }, 'Armel', 'Hyacinthe', 'Hélène',
    'Jean-Eudes', 'Bernard', 'Christophe', 'Fabrice', 'Rose de Lima', 'Barthélemy', 'Louis',
    'Natacha', 'Monique', 'Augustin', 'Sabine', 'Fiacre', 'Aristide',
  ],
  // September
  [
    'Gilles', 'Ingrid', 'Grégoire', 'Rosalie', 'Raïssa', 'Bertrand', 'Reine',
    { feast: 'Nativité de Marie' }, 'Alain', 'Inès', 'Adelphe', 'Apollinaire', 'Aimé',
    { feast: 'Croix glorieuse' }, 'Roland', 'Édith', 'Renaud', 'Nadège', 'Émilie', 'Davy',
    'Matthieu', 'Maurice', 'Constant', 'Thècle', 'Hermann', 'Côme', 'Vincent de Paul',
    'Venceslas', 'Michel', 'Jérôme',
  ],
  // October
  [
    "Thérèse de l'Enfant Jésus", 'Léger', 'Gérard', "François d'Assise", 'Fleur', 'Bruno',
    'Serge', 'Pélagie', 'Denis', 'Ghislain', 'Firmin', 'Wilfried', 'Géraud', 'Juste',
    "Thérèse d'Avila", 'Edwige', 'Baudouin', 'Luc', 'René', 'Adeline', 'Céline', 'Élodie',
    'Jean de Capistran', 'Florentin', 'Crépin', 'Dimitri', 'Émeline', 'Jude', 'Narcisse',
    'Bienvenue', 'Quentin',
  ],
  // November
  [
    { feast: 'Toussaint' }, { feast: 'Défunts' }, 'Hubert', 'Charles', 'Sylvie', 'Bertille',
    'Carine', 'Geoffroy', 'Théodore', 'Léon', { feast: 'Armistice 1918', name: 'Martin' },
    'Christian', 'Brice', 'Sidoine', 'Albert', 'Marguerite', 'Élisabeth', 'Aude', 'Tanguy',
    'Edmond', { feast: 'Présentation de Marie' }, 'Cécile', 'Clément', 'Flora', 'Catherine',
    'Delphine', 'Séverin', 'Jacques de la Marche', 'Saturnin', 'André',
  ],
  // December
  [
    'Florence', 'Viviane', 'François-Xavier', 'Barbara', 'Gérald', 'Nicolas', 'Ambroise',
    { feast: 'Immaculée Conception' }, 'Pierre Fourier', 'Romaric', 'Daniel',
    'Jeanne-Françoise de Chantal', 'Lucie', 'Odile', 'Ninon', 'Alice', 'Gaël', 'Gatien', 'Urbain',
    'Théophile', 'Pierre Canisius', 'Françoise-Xavière', 'Armand', 'Adèle',
    { feast: 'Noël', name: 'Emmanuel' }, 'Étienne', 'Jean', { feast: 'Saints Innocents' },
    'David', 'Roger', 'Sylvestre',
  ],
];

/**
 * Fêtes d'une date « AAAA-MM-JJ » : prénoms à souhaiter et fêtes du jour (fériés compris).
 * Le 29 février (Auguste) n'existe que les années bissextiles.
 */
export function feteDuJour(date) {
  const [y, m, d] = date.split('-').map(Number);
  const entry = CALENDAR[m - 1]?.[d - 1];
  const names = [];
  const feasts = [];
  if (typeof entry === 'string') names.push(entry);
  else if (entry) { feasts.push(entry.feast); if (entry.name) names.push(entry.name); }
  const holiday = frenchHolidays(y).get(date);
  // Férié déjà présent sous un autre nom (« Jour de l'An », « Armistice 1918 ») : on ne le répète pas.
  const key = (x) => x.toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ');
  if (holiday && !feasts.some((f) => key(f).startsWith(key(holiday)) || key(holiday).startsWith(key(f)))) feasts.push(holiday);
  return { names, feasts };
}
