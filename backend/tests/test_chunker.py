from app.voice.chunker import SentenceStreamBuffer


def test_sentence_chunker_splits_cleanly():
    buf = SentenceStreamBuffer(min_chars=15)
    tokens = ["Hello! ", "Your order ", "ORD-1042 ", "is delayed. ", "Thank you"]
    chunks: list[str] = []
    for tok in tokens:
        chunks.extend(buf.push(tok))
    tail = buf.flush()
    if tail:
        chunks.append(tail)

    assert len(chunks) == 2
    assert "ORD-1042 is delayed." in chunks[0]
    assert chunks[1] == "Thank you"


def test_sentence_chunker_handles_hindi_danda():
    buf = SentenceStreamBuffer(min_chars=10)
    chunks = buf.push("Aapka order kal aayega। Dhanyavaad")
    tail = buf.flush()
    assert len(chunks) == 1
    assert chunks[0] == "Aapka order kal aayega।"
    assert tail == "Dhanyavaad"
