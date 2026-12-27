#!/bin/sh
# repetir <tarefa.mjs> <segundos>: roda a tarefa, espera e roda de novo.
# A tarefa vem da pasta do repositório a cada volta: código novo vale sem refazer a imagem.
while :; do
  node "/repo/servidor/tarefas/$1" || echo "✗ $1 falhou; nova tentativa em $2 s"
  sleep "$2"
done
