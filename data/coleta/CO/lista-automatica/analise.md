# Análise da lista automática: Colômbia

A lista (`lugares.json`) está como o programa gravou. Nada foi acrescentado, tirado, corrigido ou traduzido.
As notas "bom / talvez / não serve" são **opinião de uma IA** (Claude), olhando nome, tipo e o começo do texto.

## Veredito

**Não serve como está, nem só com o aviso "sem curadoria".** Os lugares mais importantes são bons (16 de 20), mas
673 de 758 textos não estão em português, 29 estações de transporte entraram como parque, ponte etc.
(com o texto da estação) e há muitos rios, usinas e estádios. Serve como matéria-prima para uma curadoria.

## Tempo de cada programa

| programa | tempo |
|---|---|
| cercar | 4 s |
| descobrir | 33 min |
| marcar-posicoes | menos de 20 s |
| lista-automatica | 1 min 31 s |

Nenhuma base de dados falhou na busca (`basesNaoConsultadas` veio vazio).

## A. Os famosos apareceram? 35 de 40

| região | procurado | apareceu | como está / motivo |
|---|---|---|---|
| Bogotá e Boyacá | Museo del Oro | sim | Museu do Ouro |
| Bogotá e Boyacá | Museo Botero | sim | Museu Botero |
| Bogotá e Boyacá | Monserrate | sim | Morro de Monserrate |
| Bogotá e Boyacá | Plaza de Bolívar de Bogotá | sim | Praça Bolívar |
| Bogotá e Boyacá | Catedral de Sal de Zipaquirá | sim | Catedral de Sal |
| Bogotá e Boyacá | Laguna de Guatavita | sim | Laguna de Guatavita |
| Bogotá e Boyacá | Parque El Cocuy | sim | Parque nacional natural El Cocuy (repetido como "El Cocuy National Park") |
| Bogotá e Boyacá | Puente de Boyacá | sim | puente de Boyacá |
| Caribe | Castillo San Felipe de Barajas | sim | Castelo de San Felipe de Barajas |
| Caribe | Palacio de la Inquisición | sim | Palácio da Inquisição |
| Caribe | Torre del Reloj de Cartagena | sim | Puerta del Reloj (mesmo monumento) |
| Caribe | Parque Tayrona | sim | Parque Nacional Natural Tayrona |
| Caribe | Ciudad Perdida | sim | Buriticá 200 (nome estranho; o texto cita Cidade Perdida) |
| Caribe | Islas del Rosario | **não** | achadas, mas sem artigo na Wikipédia (algumas sem posição) |
| Caribe | Cabo de la Vela | sim | Cabo de la Vela |
| Caribe | Quinta de San Pedro Alejandrino | sim | Quinta de San Pedro Alejandrino |
| San Andrés e Providencia | Johnny Cay | **não** | achado só como "Playa Johnny Cay San Andres Islas", sem artigo na Wikipédia |
| San Andrés e Providencia | Parque Old Providence McBean Lagoon | sim | Parque nacional natural Old Providence McBean Lagoon |
| Medellín e Antioquia | Piedra del Peñol | sim | Piedra del Peñol |
| Medellín e Antioquia | Plaza Botero | sim | Plaza Botero |
| Medellín e Antioquia | Museo de Antioquia | sim | Museo de Antioquia |
| Medellín e Antioquia | Comuna 13 | **não** | achada, mas sem artigo na Wikipédia (o "Parque Biblioteca San Javier" não é ela) |
| Medellín e Antioquia | Parque Arví | sim | Parque Ecoturístico Arví |
| Medellín e Antioquia | Puente de Occidente | sim | puente de Occidente |
| Medellín e Antioquia | Hacienda Nápoles | sim | Hacienda Nápoles |
| Eixo Cafeeiro | Valle de Cocora | sim | Valle de Cocora |
| Eixo Cafeeiro | Parque Los Nevados | sim | Parque nacional natural Los Nevados |
| Eixo Cafeeiro | Parque del Café | sim | Parque Nacional del Café (tipo "museu", texto em inglês) |
| Santander | Cañón del Chicamocha | sim | Cañón del Chicamocha |
| Santander | Catedral de Barichara | **não** | achada, mas sem artigo na Wikipédia |
| Cali e Pacífico | Cristo Rey de Cali | sim | Monumento a Cristo Rey |
| Cali e Pacífico | La Ermita de Cali | sim | iglesia la Ermita |
| Cali e Pacífico | Basílica de Buga | sim | basílica Menor del Señor de los Milagros de Buga |
| Cali e Pacífico | Ensenada de Utría | sim | Parque nacional natural Utría |
| Sul Andino | Parque Arqueológico de San Agustín | sim | Parque Arqueológico de San Agustín |
| Sul Andino | Tierradentro | sim | Parque Arqueológico Nacional de Tierradentro |
| Sul Andino | Desierto de la Tatacoa | **não** | achado várias vezes, mas sem artigo na Wikipédia (um registro sem posição) |
| Sul Andino | Santuario de Las Lajas | sim | Santuário de Las Lajas |
| Amazônia e Llanos | Caño Cristales | sim | Caño Cristales |
| Amazônia e Llanos | Parque Amacayacu | sim | Parque nacional natural Amacayacu |

Os 5 ausentes foram encontrados pela busca (`descobertos.json`), mas ficaram fora por não terem artigo na Wikipédia
ligado ao registro. Nenhum caso de "a busca não encontrou".

O programa exclui cidades e vilas de propósito: **Villa de Leyva, Salento e Barichara não aparecem como lugares**.

## B. O que entrou presta? (amostra de 60)

| parte | bom | talvez | não serve |
|---|---|---|---|
| 20 de maior importância | 16 | 4 | 0 |
| 40 espalhados pelo resto | 7 | 22 | 11 |
| total | 23 | 26 | 11 |

### Os 20 primeiros

| # | nome | tipo | nota | motivo |
|---|---|---|---|---|
| 1 | Parque Arqueológico de San Agustín | museu | bom | sítio arqueológico principal do país |
| 2 | Santuário de Las Lajas | templo ou igreja | bom | santuário muito visitado |
| 3 | Buriticá 200 | sítio arqueológico | bom | é a Ciudad Perdida, mas com nome estranho |
| 4 | Catedral Primacial de Bogotá | templo ou igreja | bom | catedral no centro |
| 5 | Galeras | vulcão | talvez | vulcão ativo, acesso restrito |
| 6 | Museu Nacional da Colômbia | museu | bom | museu nacional |
| 7 | Nevado del Huila | serra ou montanha | talvez | alta montanha, difícil acesso |
| 8 | Nevado del Ruiz | vulcão | bom | passeio aos Nevados |
| 9 | Parque Arqueológico Nacional de Tierradentro | museu | bom | parque arqueológico |
| 10 | Praça Bolívar | praça | bom | praça principal |
| 11 | Caño Cristales | atração | bom | rio colorido famoso |
| 12 | Museu do Ouro | museu | bom | museu muito visitado |
| 13 | Castelo de San Felipe de Barajas | fortificação | bom | forte famoso |
| 14 | La Candelaria | bairro | bom | bairro histórico |
| 15 | Catedral metropolitana de Medellín | templo ou igreja | bom | catedral no centro |
| 16 | Parque Nacional Los Katios | parque nacional | talvez | parque com acesso muito restrito |
| 17 | Parque Nacional Natural Tayrona | parque nacional | bom | parque de praias famoso |
| 18 | Quinta de San Pedro Alejandrino | museu | bom | casa onde Bolívar morreu |
| 19 | Morro de Monserrate | serra ou montanha | bom | mirante famoso |
| 20 | Torre Colpatria | torre | talvez | arranha-céu; mirante interessa a parte dos turistas |

### 40 espalhados pelo resto

| # | nome | tipo | nota | motivo |
|---|---|---|---|---|
| 21 | Volcán Puracé | vulcão | talvez | trilha de vulcão |
| 22 | Observatorio Astronómico Nacional de Colombia | atração | talvez | observatório antigo, visita limitada |
| 23 | Templo Histórico de Cúcuta | templo ou igreja | talvez | igreja histórica fora do centro de Cúcuta |
| 24 | Palacio de la Cultura Rafael Uribe Uribe | palácio | bom | prédio marcante ao lado da Plaza Botero |
| 25 | Cayo Rocoso | ilha | bom | ilhota de praia em San Andrés |
| 26 | Río Guatapurí | outro | talvez | rio com balneário local |
| 27 | iglesia de la Orden Tercera | templo ou igreja | talvez | igreja pouco procurada |
| 28 | Embalse de San Rafael | represa | talvez | represa de abastecimento |
| 29 | basílica Menor del Señor de los Milagros de Buga | templo ou igreja | bom | basílica de romaria |
| 30 | Parque Artesanal Loma de la Cruz | parque | bom | parque de artesanato em Cali |
| 31 | Casa de Nariño | palácio | bom | palácio presidencial no centro |
| 32 | Nevado el Cisne | serra ou montanha | talvez | montanha remota |
| 33 | Museo El Castillo | museu | bom | museu em Medellín |
| 34 | Serrania de la Macarena | serra ou montanha | talvez | serra inteira, não um ponto |
| 35 | Meseta de Antioquia | planalto | não serve | região geográfica, não é passeio |
| 36 | Central Hidroeléctrica Miel I | outro | não serve | usina hidrelétrica |
| 37 | Cerro Pintado | serra ou montanha | talvez | montanha de fronteira |
| 38 | Catedral San Juan Bautista de la Estrada | templo ou igreja | talvez | catedral de bairro |
| 39 | Santuario de fauna y flora Guanentá Alto Río Fonce | área protegida | talvez | área protegida pouco acessível |
| 40 | Catedral de la Sagrada Familia | templo ou igreja | talvez | catedral da cidade |
| 41 | puente de Peldar | ponte | não serve | viaduto de avenida |
| 42 | Puente del Común | ponte | talvez | ponte colonial |
| 43 | Guatapé River | outro | não serve | rio com usinas, não é passeio |
| 44 | Valle de Tenza | vale | talvez | região de cidades, não um ponto |
| 45 | Cabo Corrientes | outro | talvez | cabo remoto |
| 46 | Laguna de la Herrera | lago | talvez | lagoa pouco visitada |
| 47 | Toberín | parque | não serve | estação de ônibus marcada como parque |
| 48 | Río Grande | outro | não serve | rio comum |
| 49 | isla de los Micos | ilha | bom | passeio popular em Leticia |
| 50 | Alto del Buey | serra ou montanha | talvez | montanha remota |
| 51 | El Galán | outro | não serve | estação de ônibus ainda não construída |
| 52 | Parque Metropolitano Bosque de San Carlos | parque | talvez | parque de bairro |
| 53 | Represa Arroyo Grande-El Playón | lago | talvez | represa |
| 54 | San Victorino | praça | não serve | texto fala da estação de ônibus, não da praça |
| 55 | El Abra | sítio arqueológico | talvez | sítio arqueológico pequeno |
| 56 | Central Hidroeléctrica El Quimbo | outro | não serve | usina hidrelétrica |
| 57 | Estadio Alberto Grisales | outro | não serve | estádio pequeno |
| 58 | Ciudadela San Martín | outro | não serve | edifícios comerciais |
| 59 | Catedral Nuestra Señora del Rosario de Chiquinquirá | templo ou igreja | talvez | catedral de cidade pequena |
| 60 | Patascoy | serra ou montanha | talvez | vulcão remoto |

## C. Contagens

- Total: **758** lugares.
- Mesmo nome a menos de 300 metros: **0**. Há repetidos com nomes diferentes, por exemplo "Parque nacional natural El Cocuy" e "El Cocuy National Park", ou "Embalse Salvajina" e "Represa de Salvajina".

### Por região

| região | lugares |
|---|---|
| bogota-e-boyaca | 274 |
| medellin-e-antioquia | 122 |
| caribe | 112 |
| sul-andino | 66 |
| cali-e-pacifico | 63 |
| eixo-cafeeiro | 56 |
| santander | 39 |
| amazonia-e-llanos | 18 |
| san-andres-e-providencia | 8 |

### Por tipo

| tipo | lugares |
|---|---|
| outro | 143 |
| templo ou igreja | 111 |
| museu | 84 |
| parque | 53 |
| serra ou montanha | 46 |
| atração | 31 |
| área protegida | 27 |
| praça | 22 |
| bairro | 22 |
| parque nacional | 21 |
| lago | 19 |
| teatro ou ópera | 19 |
| ponte | 18 |
| vulcão | 14 |
| jardim | 13 |
| ilha | 10 |
| monumento | 10 |
| represa | 10 |
| torre | 9 |
| sítio arqueológico | 8 |
| palácio | 8 |
| comida e bebida | 7 |
| baía | 7 |
| parque de diversões | 5 |
| natureza | 5 |
| lugar histórico | 4 |
| fortificação | 3 |
| vale | 3 |
| zoológico | 3 |
| cachoeira | 3 |
| planalto | 3 |
| praia | 3 |
| deserto | 2 |
| memorial | 2 |
| ponta ou cabo | 2 |
| centro cultural | 2 |
| cemitério | 2 |
| estátua | 2 |
| cânion | 1 |
| castelo | 1 |

### Por idioma do texto

| idioma | lugares |
|---|---|
| es | 625 |
| pt | 85 |
| en | 48 |

### O que ficou de fora

| motivo | lugares |
|---|---|
| sem artigo na Wikipédia (só em descobertos.json) | 18106 |
| sinal fraco (uma base só e menos de 3 idiomas) | 397 |
| cidade ou vila | 343 |
| escola, hospital, estação ou parecido | 22 |
| pode não existir mais (o artigo fala no passado) | 15 |
| moradia, escritório, usina ou parecido | 2 |

## Erros mais comuns

1. **Texto fora do português:** 673 de 758 (espanhol ou inglês). Exemplo: "Caño Cristales".
2. **Coisas que não são passeio:** 72 rios, além de usinas e estádios. Nem todo rio é inútil, mas a maioria interessa pouco. Exemplo: "Central Hidroeléctrica El Quimbo".
3. **Texto de outra coisa e tipo errado:** 29 entradas trazem o texto de uma estação de transporte. Exemplo: "Humedal de Córdoba" (atração) descreve uma estação do TransMilenio. Tipo errado: "Estádio El Campín" como "comida e bebida" (5 estádios como outro, 4 estádios como comida e bebida, 2 estádios como atração).

## Os 10 primeiros de cada região

San Andrés e Providencia tem menos de 10.

### bogota-e-boyaca

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Catedral Primacial de Bogotá | templo ou igreja | [fonte](https://pt.wikipedia.org/wiki/Catedral_Primacial_de_Bogot%C3%A1) |
| 2 | Museu Nacional da Colômbia | museu | [fonte](https://pt.wikipedia.org/wiki/Museu_Nacional_da_Col%C3%B4mbia) |
| 3 | Praça Bolívar | praça | [fonte](https://pt.wikipedia.org/wiki/Pra%C3%A7a_Bol%C3%ADvar_%28Bogot%C3%A1%29) |
| 4 | Museu do Ouro | museu | [fonte](https://pt.wikipedia.org/wiki/Museu_do_Ouro_%28Bogot%C3%A1%29) |
| 5 | La Candelaria | bairro | [fonte](https://pt.wikipedia.org/wiki/La_Candelaria) |
| 6 | Morro de Monserrate | serra ou montanha | [fonte](https://pt.wikipedia.org/wiki/Morro_de_Monserrate) |
| 7 | Torre Colpatria | torre | [fonte](https://pt.wikipedia.org/wiki/Torre_Colpatria) |
| 8 | Museu Botero | museu | [fonte](https://pt.wikipedia.org/wiki/Museu_Botero) |
| 9 | Museo de Arte Colonial de Bogotá | museu | [fonte](https://es.wikipedia.org/wiki/Museo_Colonial_de_Bogot%C3%A1) |
| 10 | Plaza de toros de Santamaría | teatro ou ópera | [fonte](https://es.wikipedia.org/wiki/Plaza_Cultural_la_Santamar%C3%ADa) |

### medellin-e-antioquia

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Catedral metropolitana de Medellín | templo ou igreja | [fonte](https://pt.wikipedia.org/wiki/Catedral_metropolitana_de_Medell%C3%ADn) |
| 2 | Museo de Antioquia | museu | [fonte](https://es.wikipedia.org/wiki/Museo_de_Antioquia) |
| 3 | puente de Occidente | ponte | [fonte](https://es.wikipedia.org/wiki/Puente_de_Occidente) |
| 4 | Rio Medellín | outro | [fonte](https://pt.wikipedia.org/wiki/Rio_Medell%C3%ADn) |
| 5 | Museo de Arte Moderno de Medellín | museu | [fonte](https://es.wikipedia.org/wiki/Museo_de_Arte_Moderno_de_Medell%C3%ADn) |
| 6 | Hacienda Nápoles | atração | [fonte](https://pt.wikipedia.org/wiki/Hacienda_N%C3%A1poles) |
| 7 | Parque nacional natural Las Orquídeas | área protegida | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_natural_Las_Orqu%C3%ADdeas) |
| 8 | Piedra del Peñol | serra ou montanha | [fonte](https://es.wikipedia.org/wiki/Piedra_del_Pe%C3%B1ol) |
| 9 | Teatro Pablo Tobón Uribe | teatro ou ópera | [fonte](https://es.wikipedia.org/wiki/Teatro_Pablo_Tob%C3%B3n_Uribe) |
| 10 | Palacio de la Cultura Rafael Uribe Uribe | palácio | [fonte](https://es.wikipedia.org/wiki/Palacio_de_la_Cultura_Rafael_Uribe_Uribe) |

### caribe

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Buriticá 200 | sítio arqueológico | [fonte](https://pt.wikipedia.org/wiki/Buritic%C3%A1_200) |
| 2 | Castelo de San Felipe de Barajas | fortificação | [fonte](https://pt.wikipedia.org/wiki/Castelo_de_San_Felipe_de_Barajas) |
| 3 | Parque Nacional Los Katios | parque nacional | [fonte](https://pt.wikipedia.org/wiki/Parque_Nacional_Los_Katios) |
| 4 | Parque Nacional Natural Tayrona | parque nacional | [fonte](https://pt.wikipedia.org/wiki/Parque_Nacional_Natural_Tayrona) |
| 5 | Quinta de San Pedro Alejandrino | museu | [fonte](https://es.wikipedia.org/wiki/Quinta_de_San_Pedro_Alejandrino) |
| 6 | Mezquita de Omar Ibn Al-Jattab | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Mezquita_de_Omar_Ibn_Al-Jattab) |
| 7 | Igreja de São Pedro Claver | templo ou igreja | [fonte](https://pt.wikipedia.org/wiki/Igreja_de_S%C3%A3o_Pedro_Claver_%28Cartagena%29) |
| 8 | Puerta del Reloj | torre | [fonte](https://pt.wikipedia.org/wiki/Puerta_del_Reloj_%28Cartagena%29) |
| 9 | Casa de la Aduana | museu | [fonte](https://es.wikipedia.org/wiki/Casa_de_la_Aduana) |
| 10 | Desierto de La Guajira | deserto | [fonte](https://es.wikipedia.org/wiki/Desierto_de_La_Guajira) |

### sul-andino

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Parque Arqueológico de San Agustín | museu | [fonte](https://pt.wikipedia.org/wiki/Parque_Arqueol%C3%B3gico_de_San_Agust%C3%ADn) |
| 2 | Santuário de Las Lajas | templo ou igreja | [fonte](https://pt.wikipedia.org/wiki/Santu%C3%A1rio_de_Las_Lajas) |
| 3 | Galeras | vulcão | [fonte](https://pt.wikipedia.org/wiki/Galeras) |
| 4 | Nevado del Huila | serra ou montanha | [fonte](https://pt.wikipedia.org/wiki/Nevado_del_Huila) |
| 5 | Parque Arqueológico Nacional de Tierradentro | museu | [fonte](https://pt.wikipedia.org/wiki/Parque_Arqueol%C3%B3gico_Nacional_de_Tierradentro) |
| 6 | Lagoa da Cocha | lago | [fonte](https://pt.wikipedia.org/wiki/Lagoa_da_Cocha) |
| 7 | Volcán Puracé | vulcão | [fonte](https://es.wikipedia.org/wiki/Volc%C3%A1n_Purac%C3%A9) |
| 8 | Parque nacional natural Munchique | parque nacional | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_natural_Munchique) |
| 9 | Parque nacional natural Cueva de los Guácharos | área protegida | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_natural_Cueva_de_los_Gu%C3%A1charos) |
| 10 | Macizo Colombiano | serra ou montanha | [fonte](https://es.wikipedia.org/wiki/Macizo_Colombiano) |

### cali-e-pacifico

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Estádio Deportivo Cali | atração | [fonte](https://pt.wikipedia.org/wiki/Est%C3%A1dio_Deportivo_Cali) |
| 2 | Zoológico de Cali | zoológico | [fonte](https://es.wikipedia.org/wiki/Zool%C3%B3gico_de_Cali) |
| 3 | Museo La Tertulia | museu | [fonte](https://es.wikipedia.org/wiki/Museo_La_Tertulia) |
| 4 | Teatro Jorge Isaacs | teatro ou ópera | [fonte](https://es.wikipedia.org/wiki/Teatro_Jorge_Isaacs) |
| 5 | Teatro Municipal Enrique Buenaventura | teatro ou ópera | [fonte](https://es.wikipedia.org/wiki/Teatro_Municipal_Enrique_Buenaventura) |
| 6 | Catedral Metropolitana de Cali | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Catedral_metropolitana_de_Cali) |
| 7 | El Gato del Río | monumento | [fonte](https://pt.wikipedia.org/wiki/El_Gato_del_R%C3%ADo) |
| 8 | iglesia la Ermita | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Iglesia_la_Ermita_%28Cali%29) |
| 9 | Catedral de Nuestra Señora del Rosario del Palmar | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Catedral_de_Nuestra_Se%C3%B1ora_del_Rosario_del_Palmar) |
| 10 | Complejo religioso de San Francisco | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Complejo_religioso_de_San_Francisco_%28Cali%29) |

### eixo-cafeeiro

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Nevado del Ruiz | vulcão | [fonte](https://pt.wikipedia.org/wiki/Nevado_del_Ruiz) |
| 2 | Nevado del Tolima | serra ou montanha | [fonte](https://pt.wikipedia.org/wiki/Nevado_del_Tolima) |
| 3 | Valle de Cocora | vale | [fonte](https://es.wikipedia.org/wiki/Valle_de_Cocora) |
| 4 | Parque nacional natural Los Nevados | parque nacional | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_natural_Los_Nevados) |
| 5 | Viaducto César Gaviria Trujillo | ponte | [fonte](https://es.wikipedia.org/wiki/Viaducto_C%C3%A9sar_Gaviria_Trujillo) |
| 6 | Museu do Ouro de Quimbaya | museu | [fonte](https://pt.wikipedia.org/wiki/Museu_do_Ouro_de_Quimbaya) |
| 7 | Nevado de Santa Isabel | vulcão | [fonte](https://es.wikipedia.org/wiki/Nevado_de_Santa_Isabel) |
| 8 | Río Quindío | outro | [fonte](https://es.wikipedia.org/wiki/R%C3%ADo_Quind%C3%ADo) |
| 9 | Cordilheira Ocidental | serra ou montanha | [fonte](https://pt.wikipedia.org/wiki/Cordilheira_Ocidental_%28Col%C3%B4mbia%29) |
| 10 | PANACA | parque de diversões | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_de_la_Cultura_Agropecuaria) |

### santander

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Templo Histórico de Cúcuta | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Monumento_Nacional_Templo_Hist%C3%B3rico) |
| 2 | Puente Internacional Simón Bolívar | ponte | [fonte](https://es.wikipedia.org/wiki/Puente_Internacional_Sim%C3%B3n_Bol%C3%ADvar) |
| 3 | Parroquia San José - Catedral | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Catedral_de_C%C3%BAcuta) |
| 4 | Torre del Reloj | torre | [fonte](https://es.wikipedia.org/wiki/Centro_Cultural_Torre_del_Reloj) |
| 5 | Casa de Santander | museu | [fonte](https://es.wikipedia.org/wiki/Casa_del_General_Santander) |
| 6 | Parque Santander | jardim | [fonte](https://es.wikipedia.org/wiki/Parque_Santander_%28C%C3%BAcuta%29) |
| 7 | Puente Internacional Francisco de Paula Santander | ponte | [fonte](https://es.wikipedia.org/wiki/Puente_Internacional_Francisco_de_Paula_Santander) |
| 8 | Río Fonce | outro | [fonte](https://es.wikipedia.org/wiki/R%C3%ADo_Fonce) |
| 9 | Cerro Tasajero | serra ou montanha | [fonte](https://es.wikipedia.org/wiki/Cerro_Tasajero) |
| 10 | Parque nacional del Chicamocha | parque nacional | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_del_Chicamocha) |

### amazonia-e-llanos

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Caño Cristales | atração | [fonte](https://es.wikipedia.org/wiki/Ca%C3%B1o_Cristales) |
| 2 | Bioparque los Ocarros | zoológico | [fonte](https://en.wikipedia.org/wiki/Bioparque_Los_Ocarros) |
| 3 | Parque nacional natural Amacayacu | parque nacional | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_natural_Amacayacu) |
| 4 | Parque Santander | parque | [fonte](https://es.wikipedia.org/wiki/Parque_Santander_%28Leticia%29) |
| 5 | Serrania de la Macarena | serra ou montanha | [fonte](https://en.wikipedia.org/wiki/Serran%C3%ADa_de_la_Macarena) |
| 6 | Três Fronteiras | outro | [fonte](https://pt.wikipedia.org/wiki/Tr%C3%AAs_Fronteiras_%28Brasil%29) |
| 7 | Catedral de Nuestra Señora del Carmen de Villavicencio | templo ou igreja | [fonte](https://es.wikipedia.org/wiki/Catedral_de_Nuestra_Se%C3%B1ora_del_Carmen_%28Villavicencio%29) |
| 8 | Serranía de La Lindosa | serra ou montanha | [fonte](https://es.wikipedia.org/wiki/Serran%C3%ADa_de_La_Lindosa) |
| 9 | Río Duda | outro | [fonte](https://es.wikipedia.org/wiki/R%C3%ADo_Duda) |
| 10 | Rio Meta | outro | [fonte](https://pt.wikipedia.org/wiki/Rio_Meta) |

### san-andres-e-providencia

| # | nome | tipo | fonte |
|---|---|---|---|
| 1 | Ilha de Santo André | ilha | [fonte](https://pt.wikipedia.org/wiki/Ilha_de_Santo_Andr%C3%A9_%28Col%C3%B4mbia%29) |
| 2 | Ilha de Providência | ilha | [fonte](https://pt.wikipedia.org/wiki/Ilha_de_Provid%C3%AAncia) |
| 3 | Cayo Rocoso | ilha | [fonte](https://pt.wikipedia.org/wiki/Cayo_Rocoso) |
| 4 | Parque nacional natural Old Providence McBean Lagoon | parque nacional | [fonte](https://es.wikipedia.org/wiki/Parque_nacional_natural_Old_Providence_McBean_Lagoon) |
| 5 | Big Pond | lago | [fonte](https://es.wikipedia.org/wiki/Big_Pond) |
| 6 | First Baptist Church | templo ou igreja | [fonte](https://en.wikipedia.org/wiki/First_Baptist_Church_%28San_Andr%C3%A9s%29) |
| 7 | Isla Santa Catalina | ilha | [fonte](https://es.wikipedia.org/wiki/Isla_Santa_Catalina_%28Colombia%29) |
| 8 | Ilhota Sucre | ilha | [fonte](https://pt.wikipedia.org/wiki/Ilhota_Sucre) |

## O que não foi conferido

- Se cada lugar ainda existe, está aberto ou está na posição certa.
- O texto inteiro e a página de fonte de cada lugar (só o começo do texto foi lido, e só na amostra e nos casos citados).
- As contagens de rios, estádios e estações são por nome, texto e endereço da fonte, e podem ter alguns erros para mais ou para menos.

Textos dos lugares: Wikipédia, CC BY-SA 4.0.
