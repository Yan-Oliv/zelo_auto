// YMAD-PROVENANCE: v1; owner=YMAD; project=ZELO; source=zelo-avaliacoes-foto
import { responderFoto, type Contexto } from '../../_avaliacoes.ts'

export const onRequestGet = ({ env, params }: Contexto) => responderFoto(env, params.id, true)
