function campoPix(id, valor) {
  if (!/^[\x20-\x7E]{1,99}$/.test(valor)) throw new Error('Campo Pix inválido: ' + id);
  return id + String(valor.length).padStart(2, '0') + valor;
}

function crcPix(texto) {
  let crc = 0xffff;
  for (const caractere of texto) {
    crc ^= caractere.charCodeAt(0) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function validarCrcPix(codigo) {
  return /^000201[\x20-\x7E]*6304[0-9A-F]{4}$/.test(codigo) &&
    crcPix(codigo.slice(0, -4)) === codigo.slice(-4);
}

function gerarCodigoPix({ chave, nome, cidade, total, txid }) {
  chave = chave.trim();
  nome = nome.trim();
  cidade = cidade.trim();
  if (!/^[\x21-\x7E]{1,77}$/.test(chave) || !/^[A-Za-z0-9 .&'/-]{1,25}$/.test(nome) ||
      !/^[A-Za-z0-9 .'-]{1,15}$/.test(cidade) || !/^[A-Za-z0-9]{1,25}$/.test(txid) ||
      !Number.isSafeInteger(total) || total <= 0 || total > 999999999999) {
    throw new Error('Dados Pix inválidos.');
  }
  const valor = Math.floor(total / 100) + '.' + String(total % 100).padStart(2, '0');
  const dados = [campoPix('00', '01'), campoPix('26', campoPix('00', 'br.gov.bcb.pix') + campoPix('01', chave)),
    campoPix('52', '0000'), campoPix('53', '986'), campoPix('54', valor), campoPix('58', 'BR'),
    campoPix('59', nome), campoPix('60', cidade), campoPix('62', campoPix('05', txid)), '6304'].join('');
  const codigo = dados + crcPix(dados);
  if (!validarCrcPix(codigo)) throw new Error('Falha na validação do CRC do Pix.');
  return codigo;
}

function imagemPix(codigo) {
  const qr = qrcode(0, 'M');
  qr.addData(codigo, 'Byte');
  qr.make();
  return qr.createDataURL(5, 20);
}
