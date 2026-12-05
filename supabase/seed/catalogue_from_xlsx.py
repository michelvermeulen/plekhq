"""Nettoie le fichier d'ingrédients et produit l'import SQL du catalogue Plek HQ."""
import json, sys
import openpyxl

UNITS = {'Grammes': 'g', 'Kilogrammes': 'kg', 'Litres': 'l', 'Millilitres': 'ml', 'Centilitres': 'cl', 'Unités': 'piece'}
SUPPLIERS = {
    'metro': 'Metro', 'leclerc': 'Leclerc', 'epi saveurs': 'Episaveurs', 'episaveurs': 'Episaveurs',
    'ferme des mions': 'Ferme des Mions', 'vergers de meteren': 'Vergers de Meteren',
    'boucherie cnokaert': 'Boucherie Cnockaert', 'cnockaert boeschepe': 'Boucherie Cnockaert',
    'oeuf de cassel': 'Œuf de Cassel', 'rucher des 2 poiriers': 'Rucher des 2 Poiriers',
    'vandendriessche': 'Vandendriessche', 'xavier lammar': 'Xavier Lammar',
    'atelier des arts sucrés': 'Atelier des arts sucrés', 'pont achelles': 'Pont Achelles',
    'singier boeschepe': 'Singier Boeschepe', 'abbaye du mont des cats': 'Abbaye du Mont des Cats',
    'biomonde': 'Biomonde', "fromagerie d'eecke": 'Fromagerie d’Eecke', 'boulangerie': 'Boulangerie',
    'cyril': 'Cyril', 'prolaidis': 'Prolaidis',
}

# ligne du fichier -> (nom d'ingrédient, précision produit pour les notes d'achat)
NAMES = {
    2: ('Farine blanche', None), 3: ('Farine semi-complète', None),
    4: ('Bicarbonate de sodium', 'La Baleine, doypack'), 5: ('Sel fin iodé', 'La Baleine'),
    6: ('Cannelle moulue', 'METRO Chef'), 7: ('Huile', None), 8: ('Sucre blanc', None),
    9: ('Vergeoise blonde', None), 10: ('Arôme vanille', 'METRO Chef'), 11: ('Œufs', None),
    12: ('Carottes', None), 13: ('Cerneaux de noix', 'METRO Chef, moitiés Arlequin'),
    14: ('Raisins secs', None), 15: ('Cream cheese', 'Elle & Vire'), 16: ('Crème épaisse', None),
    17: ('Beurre doux', 'Président Professionnel, gastronomique 82 % MG'),
    18: ('Cassonade', 'Béghin Say L’Antillaise, pure canne'),
    19: ('Flocons d’avoine complets bio', 'Bjorg'), 20: ('Graines de tournesol', 'METRO Chef'),
    21: ('Graines de courge', 'METRO Chef'), 22: ('Levure chimique', 'La Patelière'),
    23: ('Chocolat noir pâtissier', 'Rochambeau, tablettes 3 × 200 g'), 24: ('Fleur de sel', None),
    25: ('Cacahuètes', None), 26: ('Lait entier', 'C’est qui le patron ?!'),
    27: ('Miel de fleurs', 'Lavande et sarrasin'), 28: ('Crème fraîche épaisse 30 % MG', 'Yoplait'),
    29: ('Amandes effilées bio', 'METRO Chef'), 30: ('Amandes entières brutes bio', 'METRO Chef'),
    31: ('Noix de cajou', 'METRO Chef'), 32: ('Huile de tournesol', 'Rochambeau'),
    33: ('Fromage blanc 40 % MG', 'Laiterie Les Fayes, fromage blanc des Limousins'),
    34: ('Pommes Boskoop', None), 35: ('Carottes', None), 36: ('Sucre glace', 'Saint Louis'),
    37: ('Sirop de caramel', 'Monin'), 38: ('Café Honduras espresso', 'Pot’je Café'),
    39: ('Crème liquide UHT 30 % MG', 'METRO Chef'), 40: ('Sucre vanilliné', 'La Patelière'),
    41: ('Chocolat en poudre', None), 42: ('Crème liquide', None),
    43: ('Cacao en poudre', 'Poulain 1848'), 44: ('Chocolat pâtissier', 'Plaque'),
    45: ('Beurre doux', None), 46: ('Sirop d’agave bio', None), 47: ('Huile de coco', None),
    48: ('Oignons', None), 49: ('Coriandre moulue', 'Aro'), 50: ('Huile d’olive vierge extra', 'Ondoliva'),
    51: ('Coriandre fraîche', 'Bouquet de 150 g, France'), 52: ('Pain du moulin', None),
    53: ('Jambon', None), 54: ('Fromage Grand Mont des Cats', None), 55: ('Oranges', None),
    56: ('Amandes décortiquées', None), 57: ('Cacao en poudre', 'Poulain 1848'),
    58: ('Huile de coco bio', None), 59: ('Sirop d’agave bio', None), 60: ('Cerneaux de noix', None),
    61: ('Fromage blanc 3,2 % MG', None), 62: ('Lait entier', None), 63: ('Noix de coco râpée', None),
    64: ('Chocolat pâtissier', 'Plaque'), 65: ('Sucre blanc', None), 66: ('Sucre glace', None),
    67: ('Flocons d’avoine', None), 68: ('Beurre doux', 'Paysan Breton'), 69: ('Beurre demi-sel', None),
    70: ('Noix de pécan', None), 71: ('Fromage d’Eecke', None), 72: ('Fond de jambon blanc', None),
    73: ('Jambon blanc', None), 74: ('Lait de coco', None), 75: ('Spéculoos concassés', 'METRO Chef'),
    76: ('Beurre doux', 'Rochambeau, plaquette'), 77: ('Cream cheese', 'METRO Chef'),
    78: ('Cacao en poudre', 'Van Houten VH2'),
    79: ('Sirop d’érable', 'Les Apiculteurs Associés, bouteille de 1 L (≈ 1 320 g)'),
    80: ('Raisins secs golden', 'METRO Chef'), 81: ('Levure boulangère sèche', 'Lesaffre'),
    82: ('Chocolat au lait', None), 83: ('Avocat en cubes', 'METRO Chef'), 84: ('Pain au levain', None),
    85: ('Salade mizuna', None), 86: ('Lard fumé', None), 87: ('Pépites de chocolat noir', None),
    88: ('Noix concassées', None), 89: ('Poudre d’amande', None), 90: ('Sucre blond', None),
    91: ('Beurre doux', 'Plaquettes de 250 g'), 92: ('Levure chimique', None),
    93: ('Chocolat au lait de couverture 38 %', 'Cacao Barry, Lactée supérieure'),
}

ws = openpyxl.load_workbook(sys.argv[1], data_only=True).worksheets[0]
rows, merged = [], []
for line in range(2, 94):
    raw = [ws.cell(line, c).value for c in range(1, 7)]
    name, note = NAMES[line]
    supplier = SUPPLIERS[raw[1].strip().lower()] if raw[1] else None
    unit = UNITS[raw[2]]
    qty = float(raw[3]) if raw[3] not in (None, '') else None
    price = round(float(raw[4]) * 100, 4) if raw[4] not in (None, '') else None
    notes = []
    if note: notes.append(f'Produit : {note}')
    if isinstance(raw[5], str) and raw[5].strip(): notes.append(raw[5].strip())
    elif isinstance(raw[5], (int, float)): notes.append(f'Prix au kilo indiqué dans le fichier : {raw[5]:.2f} €'.replace('.', ','))
    item = dict(source_line=line, ingredient_name=name, supplier=supplier, pack_qty=qty if qty else None,
                pack_unit=unit, price_ht_cents=price, purchase_notes=' · '.join(notes) or None)
    dup = next((r for r in rows if (r['ingredient_name'], r['supplier'], r['pack_qty'], r['pack_unit'], r['price_ht_cents'])
                == (name, supplier, item['pack_qty'], unit, price)), None)
    if dup:
        merged.append((line, dup['source_line'], name))
        continue
    rows.append(item)

for i, r in enumerate(rows, start=1):
    r['sort_order'] = i
json.dump({'rows': rows, 'merged': merged}, open('clean.json', 'w'), ensure_ascii=False, indent=1)
print(len(rows), 'références ;', sum(r['price_ht_cents'] is None for r in rows), 'sans prix ; fusions :', merged)
