"""Extend the FFXIV catalogue with lore entries from the pinned game texts."""

from uuid import NAMESPACE_URL, uuid5

import numpy as np


LORE_TABLES = {
    'fr-AkatsukiNoteString': '13cbbf828c587c0a713ee69f1e6adba18f76a2be99aee3869b3e312aba8d757d',
    'fr-Adventure': 'c08e6a7173e2d59d979ba8c05d696afab7cb357f29809f18fce8961b230465f4',
    'fr-VVDNotebookContents': 'df8ce2d0f1a3ac45fcd72bbd60a958a4e5ee29955e56ff83cbadc13207c93c45',
}
ULDAH_TABLES = {
    'en-VVDNotebookContents': '4cb1b60d10542d611b3df84290677c9bc227851f1d7171cf34c75f3e1ebb66a0',
    'fr-quest/016/HeaVna203_01601': '53a53fff3d0fe23ae7ca8a98e4a9774506701860d836555bde1ba88e7fe3e339',
    'fr-quest/029/StmBdb107_02968': '60ab54fb2936eebe33fabd2ecf3672f440a5b38898b49faebd3f02c8abe8d3c4',
    'fr-quest/029/StmBdb108_02969': '8f4c2ce413f6038db7977752d53aaddbfe6717df11d5f4b6a33caeb6837e4c74',
}
EXPLORATION_TABLES = {
    'en-AkatsukiNoteString': '89f6407e2b4c22adf2173a2d8b7eb8ee250eaa0c0a0ce1667b4e7b4c91e90209',
    'fr-MYCWarResultNotebook': '02a2780be4fad40257a8d660160876ace687842fcd9268986eabca3c41ba8081',
    'fr-quest/000/SubLak901_00018': 'dce5f0ad531b8c8eea8cd438a43f4d35365f0d942122bb8a3a0ec8c343d5f927',
    'fr-quest/009/GaiUsc502_00990': 'ae067303d11659f0461d728999dee5a160dbe668d8007293cdab6155b046eb36',
    'fr-quest/010/JobWhm500_01084': '9cd078ad4ed84b631880b1ac5752737d037c9e386e5da302077708f62ff2484f',
    'fr-quest/025/JobPld601_02571': '6cd6e9ca6ff3914f57dbdd732d763d335973a0d0be81f015bb1862bc80096050',
    'fr-quest/040/LucKyw402_04032': '8e95729080af307f188b4e31e3ac28bac8ea58cde6bfc2bb075c9fa449114aa5',
}
LOCALITY_TABLES = {
    'fr-quest/007/GaiUsa704_00777': '333498ea495114f639aa411631acb959acaea13667816f0d820efd63ef263315',
    'fr-quest/008/GaiUsb101_00820': '6b06642d1bb5ad226c6ca00f4547f1813f49b5637881f45be83aded4c5265f86',
    'fr-quest/028/StmBdz992_02886': 'a5acf6e88a0b0703f33ceb6aa9b1d4e3cd1799028d156acce955a5680bc42c3a',
}
HISTORICAL_LORE_VERSION = '0.21'
GALUF_VERSION = '0.22'
HISTORICAL_TABLES = {
    'en-Adventure': '30d53ccc3e4608898b59152e203205e273547f1a966a20bddd3ff0c805e59ca2',
    'en-MYCWarResultNotebook': 'ca43cad142947808623b391ed9c37d42874455623c1aed973c145c0e7315bddf',
    'fr-quest/005/ManWil007_00551': 'de9c8ff1c09e99ecbdf9e8804f67baacf08ac7999e70c00a8d4aedf7deac516e',
    'fr-quest/010/JobDrg350_01068': 'dd8d54cf2ae89d6ed9602c9d2286b092091dd795290432fa9d60446c9a5a812b',
    'fr-quest/014/GaiUsd401_01474': '256fb07472043f92953036c5bf6c11e1e741fac2fa94ce20587c9befdd532928',
    'fr-quest/031/StmBdi301_03187': 'bd4a1b59f8003e1cc068acaae159ea7fd099738abeec8adea439fc2cd5632b02',
}
GALUF_TABLES = {
    'fr-quest/021/HeaVnb104_02159': '1b0e1dbaf4f39d8a54fbad9ee98aca9f9b75734c0469fd2a0ea04881594fa79d',
}

# Direct centidegrees and the weight the existing engine uses for propagation.
WEIGHTS = {'principal': (9200, .82), 'direct': (8400, .74), 'contexte': (7200, .58)}

ENTRIES = {
    'braves-du-cristal': {
        'name': 'Braves du Cristal',
        'type': 'organisation',
        'aliases': ('Les Braves du Cristal',),
        'links': (
            ('Alphinaud', 'principal', 'AkatsukiNoteString:81'),
            ('Héritiers de la Septième Aube', 'direct', 'AkatsukiNoteString:7', 'AkatsukiNoteString:81'),
            ("Ul'dah", 'contexte', 'AkatsukiNoteString:81'),
        ),
    },
    'fondation-de-saint-coinach': {
        'name': 'Fondation de Saint-Coinach',
        'type': 'organisation',
        'aliases': ('La Fondation de Saint-Coinach', 'Fondation de Saint Coinach', 'La Fondation de Saint Coinach'),
        'links': (
            ('Tour de cristal', 'principal', 'Adventure:2162765'),
            ("G'raha Tia", 'direct', 'AkatsukiNoteString:18'),
            ('Mor Dhona', 'contexte', 'Adventure:2162765'),
        ),
    },
    'bataille-de-carteneau': {
        'name': 'Bataille de Carteneau',
        'type': 'lore',
        'aliases': ('La bataille de Carteneau',),
        'links': (
            ('Louisoix', 'principal', 'AkatsukiNoteString:26'),
            ('Carteneau', 'principal', 'AkatsukiNoteString:26', 'ContentFinderConditionTransient:127'),
            ('Plaine de Carteneau', 'principal', 'ContentFinderConditionTransient:127'),
            ('Septième fléau', 'direct', 'AkatsukiNoteString:26', 'ContentFinderConditionTransient:127'),
            ('Dalamud', 'direct', 'ContentFinderConditionTransient:95'),
            ('Bahamut', 'direct', 'ContentFinderConditionTransient:95'),
        ),
    },
    'sixieme-fleau': {
        'name': 'Sixième fléau',
        'type': 'lore',
        'aliases': ('Le sixième fléau', '6e fléau'),
        'links': (
            ('Guerre de la Magie', 'principal', 'Adventure:2162843'),
            ('Mhach', 'direct', 'Adventure:2162843'),
            ('Amdapor', 'direct', 'Adventure:2162843'),
            ('Sharlayan', 'contexte', 'AkatsukiNoteString:54'),
        ),
    },
    'poing-de-rhalgr': {
        'name': 'Poing de Rhalgr',
        'type': 'organisation',
        'aliases': ('Le Poing de Rhalgr',),
        'links': (
            ('Rhalgr', 'principal', 'Adventure:2162832', 'Adventure:2162875'),
            ('Moine', 'principal', 'Adventure:2162832'),
            ('Temple du Poing', 'direct', 'Adventure:2162844'),
            ('Le Temple du Poing', 'direct', 'Adventure:2162844', 'ContentFinderConditionTransient:236'),
        ),
    },
    'glaneurs': {
        'name': 'Glaneurs',
        'type': 'organisation',
        'aliases': ('Les Glaneurs', 'glaneur', 'glaneuse'),
        'links': (
            ('Erenville', 'principal', 'AkatsukiNoteString:165'),
            ('Sharlayan', 'direct', 'AkatsukiNoteString:165'),
            ('Noumène', 'direct', 'Adventure:2162940'),
        ),
    },
    'contes-du-camelot': {
        'name': 'Contes du Camelot',
        'type': 'objet',
        'aliases': ('Les Contes du Camelot',),
        'links': (
            ('Corvos', 'principal', 'VVDNotebookContents:37', 'ContentFinderConditionTransient:1066'),
            ('Noumène', 'direct', 'VVDNotebookContents:37'),
            ('Ilsabard', 'contexte', 'VVDNotebookContents:37'),
            ('Glaneurs', 'contexte', 'ContentFinderConditionTransient:1066'),
        ),
    },
    'cristal-d-azem': {
        'name': "Cristal d'Azem",
        'type': 'objet',
        'aliases': ("Le cristal d'Azem",),
        'links': (
            ('Azem', 'principal', 'AkatsukiNoteString:72', 'AkatsukiNoteString:74'),
            ('Emet-Selch', 'principal', 'AkatsukiNoteString:74'),
            ('Cristal de mémoire', 'direct', 'AkatsukiNoteString:74'),
            ('Concile des Quatorze', 'contexte', 'AkatsukiNoteString:74'),
        ),
    },
}

ULDAH_ENTRIES = {
    'cartel-des-scorpions': {
        'name': 'Cartel des Scorpions',
        'type': 'organisation',
        'aliases': ('Le Cartel des Scorpions',),
        'english_aliases': ('VVDNotebookContents:5', ('The Syndicate', 'Syndicate')),
        'links': (
            ("Ul'dah", 'principal', 'quest/029/StmBdb107_02968:54', 'quest/029/StmBdb107_02968:62'),
            ('Godbert', 'principal', 'quest/029/StmBdb107_02968:66', 'quest/029/StmBdb107_02968:83'),
            ('Dulala', 'principal', 'quest/016/HeaVna203_01601:6'),
            ('Nanamo Ul Namo', 'direct', 'quest/029/StmBdb107_02968:66', 'quest/029/StmBdb107_02968:83'),
        ),
    },
    'monetaristes': {
        'name': 'Monétaristes',
        'type': 'organisation',
        'aliases': ('Les Monétaristes', 'monétariste'),
        'english_aliases': ('VVDNotebookContents:5', ('Monetarists', 'The Monetarists')),
        'links': (
            ('Cartel des Scorpions', 'direct', 'VVDNotebookContents:5'),
            ('Lolorito', 'principal', 'quest/029/StmBdb108_02969:60', 'quest/029/StmBdb108_02969:61'),
            ('Braves du Cristal', 'direct', 'AkatsukiNoteString:7'),
            ('Nanamo Ul Namo', 'direct', 'AkatsukiNoteString:7', 'quest/029/StmBdb108_02969:61'),
            ("Ul'dah", 'contexte', 'AkatsukiNoteString:7'),
        ),
    },
}

EXPLORATION_ENTRIES = {
    'canalisations-sildiennes': {
        'name': 'Canalisations sildiennes',
        'type': 'lieu',
        'aliases': ('Les canalisations sildiennes',),
        'english_aliases': ('PlaceName:4199', ("The Sil'dihn Subterrane",)),
        'links': (
            ("Sil'dih", 'principal', 'ContentFinderConditionTransient:868'),
            ('Nanamo Ul Namo', 'principal', 'ContentFinderConditionTransient:868'),
            ("Ul'dah", 'direct', 'VVDNotebookContents:8', 'VVDNotebookContents:12'),
            ('Thanalan', 'contexte', 'ContentFinderConditionTransient:868'),
            ('Cartel des Scorpions', 'contexte', 'VVDNotebookContents:5'),
        ),
    },
    'colisee-d-uldah': {
        'name': "Colisée d'Ul'dah",
        'type': 'lieu',
        'aliases': ("Le Colisée d'Ul'dah", 'Colisée', 'Le Colisée'),
        'english_aliases': ('PlaceName:622', ('The Coliseum', 'Coliseum')),
        'links': (
            ("Ul'dah", 'principal', 'quest/025/JobPld601_02571:1'),
            ('Gladiateur', 'principal', 'PlaceName:624', 'quest/025/JobPld601_02571:3'),
            ('Nanamo Ul Namo', 'direct', 'quest/025/JobPld601_02571:113', 'quest/025/JobPld601_02571:115'),
            ('Paladin', 'contexte', 'quest/025/JobPld601_02571:1', 'quest/025/JobPld601_02571:4'),
        ),
    },
    'trouvaille-de-saint-coinach': {
        'name': 'Trouvaille de Saint-Coinach',
        'type': 'lieu',
        'aliases': ('La Trouvaille de Saint-Coinach', 'Trouvaille de Saint Coinach', 'La Trouvaille de Saint Coinach'),
        'english_aliases': ('PlaceName:416', ("Saint Coinach's Find",)),
        'links': (
            ('Fondation de Saint-Coinach', 'principal', 'quest/009/GaiUsc502_00990:1', 'quest/009/GaiUsc502_00990:2'),
            ('Mor Dhona', 'principal', 'quest/000/SubLak901_00018:48', 'quest/000/SubLak901_00018:51'),
            ('Glas des revenants', 'direct', 'quest/009/GaiUsc502_00990:1', 'quest/009/GaiUsc502_00990:2'),
            ('Tour de cristal', 'direct', 'quest/009/GaiUsc502_00990:49', 'Adventure:2162765'),
        ),
    },
    'rocasternes': {
        'name': 'Rocasternes',
        'type': 'lieu',
        'aliases': (),
        'english_aliases': ('PlaceName:3571', ('Terncliff',)),
        'links': (
            ('Werlyt', 'principal', 'quest/040/LucKyw402_04032:5', 'quest/040/LucKyw402_04032:52'),
            ('Gaius', 'direct', 'ContentFinderConditionTransient:762'),
            ('Arme Émeraude', 'direct', 'ContentFinderConditionTransient:762'),
            ('Castrum Marinum', 'contexte', 'ContentFinderConditionTransient:762'),
        ),
    },
    'ziggourat': {
        'name': 'La Ziggourat',
        'type': 'lieu',
        'aliases': ('Ziggourat',),
        'english_aliases': ('PlaceName:2644', ('The Ziggurat',)),
        'links': (
            ('Les Pics', 'principal', 'Adventure:2162843', 'Level:6943083', 'TerritoryType:620', 'PlaceName:2407'),
            ('Sixième fléau', 'principal', 'Adventure:2162843'),
            ('Mhach', 'direct', 'Adventure:2162843'),
            ('Amdapor', 'direct', 'Adventure:2162843'),
            ('Guerre de la Magie', 'direct', 'Adventure:2162843'),
        ),
    },
    'nagxia': {
        'name': 'Nagxia',
        'type': 'lieu',
        'aliases': (),
        'links': (
            ('Doma', 'direct', 'MYCWarResultNotebook:31', 'MYCWarResultNotebook:49'),
            ('Hien', 'direct', 'MYCWarResultNotebook:49'),
            ('Dalmasca', 'direct', 'MYCWarResultNotebook:49'),
        ),
    },
    'brancharquee': {
        'name': 'Brancharquée',
        'type': 'lieu',
        'aliases': (),
        'english_aliases': ('PlaceName:70', ('Bentbranch',)),
        'links': (
            ('Forêt centrale', 'principal', 'PlaceName:70', 'Adventure:2162698',
             'Level:4877070', 'TerritoryType:148', 'PlaceName:54'),
            ('Chocobo', 'principal', 'Adventure:2162698'),
            ('Ishgard', 'contexte', 'Adventure:2162698'),
        ),
    },
    'camp-des-sentes-tranquilles': {
        'name': 'Camp des Sentes tranquilles',
        'type': 'lieu',
        'aliases': ('Le Camp des Sentes tranquilles', 'Sentes tranquilles'),
        'english_aliases': ('PlaceName:123', ('Camp Tranquil',)),
        'links': (
            ('Forêt du sud', 'principal', 'quest/010/JobWhm500_01084:2', 'quest/010/JobWhm500_01084:25'),
            ('Raya-O-Senna', 'principal', 'quest/010/JobWhm500_01084:25'),
            ('Mage blanc', 'direct', 'quest/010/JobWhm500_01084:102', 'quest/010/JobWhm500_01084:105'),
        ),
    },
    'lames-de-cuivre': {
        'name': 'Lames de cuivre',
        'type': 'organisation',
        'aliases': ('Les Lames de cuivre',),
        'links': (
            ("Ul'dah", 'principal', 'Adventure:2162707', 'Adventure:2162740'),
            ('Thanalan central', 'direct', 'Adventure:2162740', 'Level:4879611', 'TerritoryType:141', 'PlaceName:43'),
            ('Thanalan oriental', 'direct', 'Adventure:2162707', 'Level:4877082', 'TerritoryType:145', 'PlaceName:44'),
        ),
    },
    'forges-de-garlond': {
        'name': 'Forges de Garlond',
        'type': 'organisation',
        'aliases': ('Les Forges de Garlond',),
        'english_aliases': ('AkatsukiNoteString:110', ('Garlond Ironworks',)),
        'links': (
            ('Cid', 'principal', 'AkatsukiNoteString:112'),
            ('Magitek', 'direct', 'AkatsukiNoteString:112'),
            ('Tour de cristal', 'direct', 'AkatsukiNoteString:18'),
            ('Fondation de Saint-Coinach', 'direct', 'AkatsukiNoteString:18'),
        ),
    },
}


def locality(name, place_row, links, *, aliases=()):
    return {'name': name, 'type': 'lieu', 'place_row': place_row, 'aliases': aliases, 'links': links}


LOCALITIES = {
    'gare-de-roncenoire': locality('Gare de Roncenoire', '290', (
        ('Thanalan central', 'principal', 'Adventure:2162740', 'PlaceName:43'),
        ('Lames de cuivre', 'direct', 'Adventure:2162740'),
        ("Ul'dah", 'direct', 'Adventure:2162740'),
    ), aliases=('La Gare de Roncenoire',)),
    'brumebleue': locality('Brumebleue', '258', (
        ('Thanalan septentrional', 'principal', 'Adventure:2162752', 'PlaceName:46'),
        ('Céruléum', 'principal', 'Adventure:2162752'),
        ('Thanalan', 'contexte', 'TerritoryType:147', 'PlaceName:24'),
    )),
    'petite-ala-mhigo': locality('Petite Ala Mhigo', '313', (
        ('Thanalan méridional', 'principal', 'Quest:66228', 'Level:3974981', 'PlaceName:45'),
        ('Gundobald', 'principal', 'quest/007/GaiUsa704_00777:1', 'quest/028/StmBdz992_02886:5'),
        ('Ala Mhigo', 'direct', 'quest/028/StmBdz992_02886:3', 'quest/028/StmBdz992_02886:5'),
    )),
    'bazar-dore': locality('Bazar doré', '304', (
        ('Thanalan oriental', 'principal', 'Adventure:2162743', 'PlaceName:44'),
        ("Ul'dah", 'direct', 'Adventure:2162743'),
        ('Mithril', 'contexte', 'Adventure:2162743'),
    ), aliases=('Le Bazar doré',)),
    'oasis-oubliee': locality('Oasis oubliée', '323', (
        ('Thanalan méridional', 'principal', 'Quest:66356', 'quest/008/GaiUsb101_00820:1', 'PlaceName:45'),
        ("Miqo'te", 'direct', 'quest/008/GaiUsb101_00820:1', 'quest/008/GaiUsb101_00820:53'),
        ('Sagolii', 'direct', 'quest/008/GaiUsb101_00820:1', 'quest/008/GaiUsb101_00820:55'),
    ), aliases=("L'Oasis oubliée",)),
    'camp-de-cime-des-nuages': locality('Camp de Cime-des-nuages', '2116', (
        ("L'Écume des cieux d'Abalathia", 'principal', 'Adventure:2162789'),
        ('Maison Haillenarte', 'principal', 'Adventure:2162789'),
        ('Aéronef', 'direct', 'Adventure:2162789'),
        ('Ishgard', 'contexte', 'Adventure:2162789'),
    )),
    'les-pruches': locality('Les Pruches', '2208', (
        ('Hautes terres du Coerthas occidental', 'principal', 'Adventure:2162773'),
        ('Septième fléau', 'direct', 'Adventure:2162773'),
        ('Coerthas', 'contexte', 'TerritoryType:397', 'PlaceName:25'),
    ), aliases=('Pruches',)),
    'ala-gannha': locality('Ala Gannha', '2646', (
        ('Les Pics', 'principal', 'Adventure:2162840'),
        ('Ala Mhigo', 'direct', 'Adventure:2162840'),
        ('Meffrid', 'direct', 'Quest:67993', 'ENpcResident:1020376'),
        ('Gyr Abania', 'contexte', 'Adventure:2162840'),
    )),
    'ala-ghiri': locality('Ala Ghiri', '2660', (
        ('Les Pics', 'principal', 'Adventure:2162878'),
        ('Ala Mhigo', 'direct', 'Adventure:2162878'),
        ("M'naago", 'direct', 'Quest:68071', 'ENpcResident:1020600'),
        ('Garlemald', 'contexte', 'Adventure:2162878'),
    )),
    'atrefroid': locality('Âtrefroid', '2669', (
        ('Les Pics', 'principal', 'Adventure:2162838'),
        ('Raubahn', 'principal', 'Adventure:2162838'),
        ('Ala Mhigo', 'contexte', 'Adventure:2162838'),
    )),
    'rochers-d-aguet': locality("Rochers d'aguet", '2634', (
        ('Les Marges', 'principal', 'Adventure:2162836'),
        ('Tribu du soleil', 'principal', 'Adventure:2162836'),
        ('Garlemald', 'contexte', 'Adventure:2162836'),
    ), aliases=("Les Rochers d'aguet",)),
    'queues-liees': locality('Queues-liées', '3135', (
        ('Amh Araeng', 'principal', 'Adventure:2162918'),
        ('Nabaath Areng', 'direct', 'Adventure:2162918'),
        ('Talos', 'direct', 'Adventure:2162918'),
        ('Mystel', 'contexte', 'Adventure:2162918'),
    )),
    'gare-de-tertium': locality('Gare de Tertium', '3915', (
        ('Garlemald', 'principal', 'Adventure:2162962'),
        ('Magitek', 'direct', 'Adventure:2162962'),
        ('Ilsabard', 'contexte', 'TerritoryType:958', 'PlaceName:3703'),
    ), aliases=('La Gare de Tertium',)),
    'le-grand-oeuvre': locality('Le Grand Œuvre', '3886', (
        ('Thavnair', 'principal', 'Adventure:2162961'),
        ('Alchimiste', 'principal', 'Adventure:2162961'),
        ('Matsya', 'direct', 'Quest:69908', 'ENpcResident:1038616'),
    ), aliases=('Grand Œuvre',)),
    'la-fournee': locality('La Fournée', '4603', (
        ("Kozama'uka", 'principal', 'Adventure:2162998'),
        ('Artisan', 'direct', 'Adventure:2162998'),
        ('Yok Tural', 'contexte', 'TerritoryType:1188', 'PlaceName:4500'),
    )),
}

HISTORICAL_ENTRIES = {
    'papashan': {
        'name': 'Papashan', 'type': 'personnage', 'aliases': (),
        'links': (
            ("Casques d'argent", 'principal', 'quest/005/ManWil007_00551:122'),
            ('Nanamo Ul Namo', 'direct', 'quest/005/ManWil007_00551:5', 'VVDNotebookContents:1'),
            ("Ul'dah", 'direct', 'VVDNotebookContents:1'),
        ),
    },
    'casques-d-argent': {
        'name': "Casques d'argent", 'type': 'organisation',
        'aliases': ("Les Casques d'argent", "Casque d'argent"),
        'english_aliases': ('Adventure:2162701', ('Sultansworn',)),
        'links': (
            ("Ul'dah", 'principal', 'Adventure:2162701'),
            ('Nanamo Ul Namo', 'principal', 'quest/005/ManWil007_00551:5', 'quest/005/ManWil007_00551:97'),
        ),
    },
    'grande-chasse-aux-zombis': {
        'name': 'Grande chasse aux zombis', 'type': 'lore',
        'aliases': ('La Grande chasse aux zombis',),
        'english_aliases': ('VVDNotebookContents:2', ('Zombie purge',)),
        'links': (
            ("Sil'dih", 'principal', 'VVDNotebookContents:2'),
            ("Amalj'aa", 'principal', 'VVDNotebookContents:2', 'VVDNotebookContents:5'),
            ("Zahar'ak", 'direct', 'VVDNotebookContents:5'),
            ('Canalisations sildiennes', 'direct', 'VVDNotebookContents:2', 'VVDNotebookContents:5'),
        ),
    },
    'quatrieme-fleau': {
        'name': 'Quatrième fléau', 'type': 'lore',
        'aliases': ('Le quatrième fléau', '4e fléau'),
        'english_aliases': ('AkatsukiNoteString:36', ('Fourth Umbral Calamity',)),
        'links': (
            ('Tour de cristal', 'principal', 'quest/014/GaiUsd401_01474:3', 'AkatsukiNoteString:36'),
            ('Empire allagois', 'principal', 'AkatsukiNoteString:36'),
            ('Xande', 'direct', 'AkatsukiNoteString:36'),
            ('Amon', 'direct', 'AkatsukiNoteString:36'),
        ),
    },
    'haldrath': {
        'name': 'Haldrath', 'type': 'personnage', 'aliases': ('Haldrath le draconicide',),
        'links': (
            ('Dragon céleste', 'principal', 'quest/010/JobDrg350_01068:1'),
            ('Nidhogg', 'principal', 'quest/010/JobDrg350_01068:1'),
            ('Estinien', 'direct', 'quest/010/JobDrg350_01068:49'),
            ('Ishgard', 'contexte', 'Adventure:2162810', 'quest/010/JobDrg350_01068:54'),
        ),
    },
    'la-pique': locality('La Pique', '2215', (
        ('Haldrath', 'principal', 'Adventure:2162810'),
        ('Hautes terres du Coerthas occidental', 'principal', 'Adventure:2162810'),
        ('Dragon céleste', 'direct', 'Adventure:2162810'),
    ), aliases=('Pique',)),
    'larmes-de-lente': {
        'name': 'Larmes de Lenté', 'type': 'organisation', 'aliases': ('Les Larmes de Lenté',),
        'english_aliases': ('MYCWarResultNotebook:48', ("Lente's Tears",)),
        'links': (
            ('Fran', 'principal', 'quest/031/StmBdi301_03187:170', 'MYCWarResultNotebook:48'),
            ('Dalmasca', 'principal', 'quest/031/StmBdi301_03187:6', 'MYCWarResultNotebook:48'),
            ('Alliance éorzéenne', 'direct', 'quest/031/StmBdi301_03187:190'),
        ),
    },
    'voie-verdoyante': {
        'name': 'Voie verdoyante', 'type': 'organisation', 'aliases': ('La Voie verdoyante',),
        'english_aliases': ('MYCWarResultNotebook:6', ('Verdant Path',)),
        'links': (
            ('Bozja', 'principal', 'MYCWarResultNotebook:26'),
            ('Lames de Gunnhildr', 'direct', 'MYCWarResultNotebook:6', 'MYCWarResultNotebook:26'),
            ('Samouraï', 'contexte', 'MYCWarResultNotebook:6'),
        ),
    },
    'dabog-aan-inivisch': {
        'name': 'Dabog aan Inivisch', 'type': 'personnage', 'aliases': ('Dabog',),
        'links': (
            ('IVe légion', 'principal', 'MYCWarResultNotebook:14'),
            ('Sicinius', 'principal', 'MYCWarResultNotebook:14', 'MYCWarResultNotebook:43'),
            ('Bozja', 'direct', 'MYCWarResultNotebook:14'),
            ('Magitek', 'direct', 'MYCWarResultNotebook:14'),
        ),
    },
    'le-grand-vide': locality('Le Grand Vide', '3143', (
        ('Déluge de Lumière', 'principal', 'AkatsukiNoteString:77'),
        ('Premier reflet', 'principal', 'AkatsukiNoteString:77'),
        ("Éveil d'Éden", 'direct', 'ContentFinderConditionTransient:653'),
        ('Ryne', 'direct', 'ContentFinderConditionTransient:653'),
    ), aliases=('Grand Vide',)),
    'peuple-de-la-nuit': {
        'name': 'Peuple de la Nuit', 'type': 'peuple', 'aliases': ('Le Peuple de la Nuit',),
        'english_aliases': ('Adventure:2162926', ("Night's Blessed",)),
        'links': (
            ("Rak'tika", 'principal', 'Adventure:2162926'),
            ('Forteresse de Gohn', 'principal', 'Adventure:2162926'),
            ('Serpentige', 'direct', 'Adventure:2162926'),
            ('Purgateur', 'contexte', 'Adventure:2162926'),
        ),
    },
    'preservation': {
        'name': 'Préservation', 'type': 'organisation', 'aliases': ('La Préservation',),
        'links': (
            ('Oblivion', 'principal', 'AkatsukiNoteString:158'),
            ('Alexandrie', 'direct', 'AkatsukiNoteString:155'),
            ('Éternels', 'direct', 'AkatsukiNoteString:158', 'AkatsukiNoteString:185'),
            ('Sphene', 'direct', 'AkatsukiNoteString:185'),
        ),
    },
    'calyx': {
        'name': 'Calyx', 'type': 'personnage', 'aliases': (),
        'links': (
            ('Préservation', 'principal', 'ContentFinderConditionTransient:1028'),
            ('Éternels', 'principal', 'AkatsukiNoteString:169'),
            ('Oblivion', 'direct', 'AkatsukiNoteString:158'),
            ('Sphene', 'direct', 'AkatsukiNoteString:169'),
        ),
    },
    'guerre-des-fulgurations': {
        'name': 'Guerre des fulgurations', 'type': 'lore', 'aliases': ('La Guerre des fulgurations',),
        'english_aliases': ('AkatsukiNoteString:185', ('Storm Surge',)),
        'links': (
            ('Sphene', 'principal', 'AkatsukiNoteString:185'),
            ('Alexandrie', 'principal', 'AkatsukiNoteString:185'),
            ('Continent de la Brume', 'direct', 'AkatsukiNoteString:185'),
            ('Préservation', 'contexte', 'AkatsukiNoteString:155', 'AkatsukiNoteString:185'),
        ),
    },
}

GALUF_ENTRIES = {
    'galuf-baldesion': {
        'name': 'Galuf Baldesion', 'type': 'personnage', 'aliases': ('Galuf',),
        'links': (
            ('Krile', 'principal', 'AkatsukiNoteString:22', 'quest/021/HeaVnb104_02159:55'),
            ('Étudiants de Baldesion', 'principal', 'AkatsukiNoteString:97'),
            ('Île de Val', 'principal', 'AkatsukiNoteString:97', 'quest/021/HeaVnb104_02159:54'),
            ('Sharlayan', 'direct', 'AkatsukiNoteString:22', 'AkatsukiNoteString:97'),
            ('Baldesion', 'direct', 'AkatsukiNoteString:22'),
            ('Eurêka', 'contexte', 'AkatsukiNoteString:97', 'ContentFinderConditionTransient:639'),
        ),
    },
}

RELEASES = {
    '0.8': (LORE_TABLES, ENTRIES),
    '0.9': (ULDAH_TABLES, ULDAH_ENTRIES),
    '0.10': (EXPLORATION_TABLES, EXPLORATION_ENTRIES),
    '0.19': (LOCALITY_TABLES, LOCALITIES),
    HISTORICAL_LORE_VERSION: (HISTORICAL_TABLES, HISTORICAL_ENTRIES),
    GALUF_VERSION: (GALUF_TABLES, GALUF_ENTRIES),
}
VERSION = next(reversed(RELEASES))

REFERENCE_FORMS = {
    HISTORICAL_LORE_VERSION: (
        ('Ancien', ('Anciens', 'Les Anciens'), 'AkatsukiNoteString:193'),
    ),
    GALUF_VERSION: (
        ("Le Val d'Aurum", ("Val d'Aurum",), 'PlaceName:65'),
        ('Galuf Baldesion', ('Galuf',), 'AkatsukiNoteString:97'),
    ),
}


def source_text(tables, reference, language='fr'):
    sheet, row = reference.split(':', 1)
    return ' '.join(tables[f'{language}-{sheet}'][row].values()).replace('\u00ad', '')


def add_reference_forms(catalogue, tables, norm, label, forms, reference):
    entry, = (entry for entry in catalogue['entities'] if entry['libelle_fr'] == label)
    witness = norm(source_text(tables, reference))
    known = {alias['normalise']: alias['entites'] for alias in catalogue['aliases']}
    for form in forms:
        spelling = norm(form)
        if spelling not in witness:
            raise ValueError(f'Appellation de référence FFXIV absente de la source. {form} ({reference})')
        if spelling not in known:
            catalogue['aliases'].append({
                'id': f'lx:nom:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:" + spelling)}',
                'normalise': spelling,
                'entites': [entry['id']],
            })
        elif known[spelling] != [entry['id']]:
            raise ValueError(f'Appellation de référence FFXIV ambiguë. {form}')
    previous_forms = entry.get('formes_reference_fr', [label])
    entry['formes_reference_fr'] = list(dict.fromkeys([*previous_forms, *forms]))


def entry_spellings(entry, tables, norm):
    name = entry['name']
    forms = [name, *entry['aliases']]
    if 'place_row' in entry:
        row = entry['place_row']
        if tables['fr-PlaceName'][row]['Name'] != name:
            raise ValueError(f'Libellé FFXIV incompatible avec la table des lieux. {name}')
        english = tables['en-PlaceName'][row]['Name']
        if english and norm(english) != norm(name):
            forms.append(english)
    if 'english_aliases' in entry:
        reference, translations = entry['english_aliases']
        text = norm(source_text(tables, reference, 'en'))
        for translation in translations:
            if norm(translation) not in text:
                raise ValueError(f'Appellation FFXIV absente de la source anglaise. {translation}')
        forms.extend(translations)
    return forms


def extend_lore(engine, entities, aliases, matrix, walk, tables, entries):
    new_entities = [
        {'id': f'lx:ffxiv:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:lore:" + key)}',
         'libelle_fr': entry['name'], 'type': entry['type'], 'libelle_fr_confirme': True,
         'references_officielles': (
             [{'sheet': 'PlaceName', 'row_id': entry['place_row']}] if 'place_row' in entry else []
         ),
         'appellations_historiques': entry_spellings(entry, tables, engine.norm)}
        for key, entry in entries.items()
    ]
    expanded = entities + new_entities
    labels = [entry['libelle_fr'] for entry in expanded]
    positions = {label: index for index, label in enumerate(labels)}
    previous_size = len(entities)
    graph = np.zeros((len(expanded), len(expanded)), dtype=walk.dtype)
    graph[:previous_size, :previous_size] = walk
    known_spellings = {alias['normalise'] for alias in aliases}
    new_aliases, proofs, direct_scores = [], [], {}

    for entity, entry in zip(new_entities, entries.values(), strict=True):
        name = entity['libelle_fr']
        for form in entity['appellations_historiques']:
            spelling = engine.norm(form)
            if spelling in known_spellings:
                raise ValueError(f'Appellation de lore FFXIV déjà utilisée. {form}')
            known_spellings.add(spelling)
            new_aliases.append({
                'id': f'lx:nom:{uuid5(NAMESPACE_URL, "lexicalis:ffxiv:" + spelling)}',
                'normalise': spelling, 'entites': [entity['id']],
            })

        source_texts = []
        i = positions[name]
        for neighbor, strength, *sources in entry['links']:
            j = positions[neighbor]
            pair = tuple(sorted((i, j)))
            if i == j or pair in direct_scores:
                raise ValueError(f'Relation de lore FFXIV en double. {name} / {neighbor}')
            source_texts.extend(source_text(tables, source) for source in sources)
            score, diffusion = WEIGHTS[strength]
            graph[i, j] = graph[j, i] = diffusion
            direct_scores[pair] = score
            proofs.append({'a': name, 'b': neighbor, 'relation': f'lore_{strength}', 'sources': sources})
        if engine.norm(name) not in engine.norm(' '.join(source_texts)):
            raise ValueError(f'Libellé de lore FFXIV absent des sources. {name}')

    # Keep the scored legacy block and use graph propagation only on the added rows.
    temperatures = np.zeros(graph.shape, dtype=matrix.dtype)
    temperatures[:previous_size, :previous_size] = matrix
    derived = engine.diffuse(graph, expanded)[previous_size:, :]
    temperatures[previous_size:, :] = np.rint(derived * 100).astype(matrix.dtype)
    temperatures[:, previous_size:] = temperatures[previous_size:, :].T
    for (i, j), score in direct_scores.items():
        temperatures[i, j] = temperatures[j, i] = score
    np.fill_diagonal(temperatures, 10000)
    return new_entities, new_aliases, temperatures, graph, proofs
