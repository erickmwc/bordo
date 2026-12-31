#!/usr/bin/env python3
"""Traduz para português os textos da lista automática, com um modelo livre (M2M100, licença MIT).

Não usa IA paga. Uso: python3 scripts/coleta/traduzir.py <CC>
Lê `lista-automatica/lugares.json` e grava `lista-automatica/traducoes.json`; o que já foi
traduzido (mesmo texto de origem) não é refeito. Precisa de torch, transformers e sentencepiece.
"""
import hashlib
import json
import os
import re
import sys
import time

MODELO = 'facebook/m2m100_418M'
LOTE = 16


def chave(frase, idioma):
    return hashlib.sha1(f'{idioma}|{frase}'.encode()).hexdigest()[:16]


def pendentes(lugares, prontas):
    """Frases ainda sem tradução, por idioma, das mais curtas às mais longas."""
    faltam = {}
    for lugar in lugares:
        for frase in lugar.get('frases', []):
            if chave(frase, lugar['idioma']) not in prontas:
                faltam.setdefault(lugar['idioma'], set()).add(frase)
    return {idioma: sorted(f, key=lambda x: (len(x), x)) for idioma, f in faltam.items()}


def gravar(arquivo, prontas):
    with open(arquivo, 'w', encoding='utf-8') as saida:
        json.dump(dict(sorted(prontas.items())), saida, ensure_ascii=False, indent=0)
        saida.write('\n')


def main(pais):
    if not re.fullmatch(r'[A-Z]{2}(-[A-Z]{2})?', pais):
        sys.exit('Diga o código do país, como AR ou BR-AL')
    pasta = os.path.join('data', 'coleta', pais, 'lista-automatica')
    with open(os.path.join(pasta, 'lugares.json'), encoding='utf-8') as entrada:
        lugares = json.load(entrada)['lugares']
    arquivo = os.path.join(pasta, 'traducoes.json')
    prontas = {}
    if os.path.exists(arquivo):
        with open(arquivo, encoding='utf-8') as entrada:
            prontas = json.load(entrada)
    faltam = pendentes(lugares, prontas)
    total = sum(len(f) for f in faltam.values())
    print(f'{total} frases para traduzir', flush=True)
    if not total:
        return

    import torch
    from transformers import M2M100ForConditionalGeneration, M2M100Tokenizer

    torch.set_num_threads(os.cpu_count() or 2)
    tradutor = M2M100Tokenizer.from_pretrained(MODELO)
    modelo = M2M100ForConditionalGeneration.from_pretrained(MODELO).eval()
    inicio = time.time()
    feitas = 0
    for idioma, frases in faltam.items():
        tradutor.src_lang = idioma
        for i in range(0, len(frases), LOTE):
            lote = frases[i:i + LOTE]
            entrada = tradutor(lote, return_tensors='pt', padding=True, truncation=True, max_length=400)
            with torch.inference_mode():
                saida = modelo.generate(
                    **entrada,
                    forced_bos_token_id=tradutor.get_lang_id('pt'),
                    num_beams=2,
                    max_new_tokens=int(entrada['input_ids'].shape[1] * 1.5) + 20,
                    no_repeat_ngram_size=6,
                )
            for frase, texto in zip(lote, tradutor.batch_decode(saida, skip_special_tokens=True)):
                prontas[chave(frase, idioma)] = texto.strip()
            feitas += len(lote)
            if (i // LOTE) % 10 == 0:
                gravar(arquivo, prontas)
                print(f'{feitas}/{total} em {time.time() - inicio:.0f} s', flush=True)
    gravar(arquivo, prontas)
    print(f'{feitas} frases traduzidas em {time.time() - inicio:.0f} s', flush=True)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '')
