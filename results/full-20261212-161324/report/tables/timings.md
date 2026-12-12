**Training and inference time, mean ± std over seeds (run full-20261212-161324)**

| Variant | Train messages | Training time (s) | Inference (ms/message) |
|---|---|---|---|
| naive_bayes | 3611 | 0.17 ± 0.00 | 0.0361 ± 0.0128 |
| cnn_lstm_word | 3611 | 4.53 ± 0.60 | 0.0232 ± 0.0041 |
| cnn_lstm_bpe | 3611 | 6.14 ± 0.71 | 0.0668 ± 0.0099 |
| naive_bayes_aug | 7222 | 0.32 ± 0.00 | 0.0272 ± 0.0005 |
| cnn_lstm_word_aug | 7222 | 6.77 ± 0.50 | 0.0264 ± 0.0031 |
| cnn_lstm_bpe_aug | 7222 | 10.86 ± 2.50 | 0.0669 ± 0.0095 |
