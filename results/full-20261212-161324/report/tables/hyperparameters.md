**Hyperparameters per variant (run full-20261212-161324)**

| Variant | Kind | Tokenizer | Trainable params | Augmentation | Hyperparameters |
|---|---|---|---|---|---|
| naive_bayes | naive_bayes | TF-IDF |  | none | alpha=0.1, ngram_max=2, min_df=1, max_features=None, sublinear_tf=True |
| cnn_lstm_word | cnn_lstm | word (vocab 5000, max_len 33) | 714369 | none | embedding_dim=128, filters=64, kernel_size=5, pool_size=2, lstm_units=64, dropout=0.4, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
| cnn_lstm_bpe | cnn_lstm | bpe (vocab 4000, max_len 48) | 586369 | none | embedding_dim=128, filters=64, kernel_size=5, pool_size=2, lstm_units=64, dropout=0.4, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
| naive_bayes_aug | naive_bayes | TF-IDF |  | strength 0.3, copies 1 | alpha=0.1, ngram_max=2, min_df=1, max_features=None, sublinear_tf=True |
| cnn_lstm_word_aug | cnn_lstm | word (vocab 5000, max_len 36) | 714369 | strength 0.3, copies 1 | embedding_dim=128, filters=64, kernel_size=5, pool_size=2, lstm_units=64, dropout=0.4, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
| cnn_lstm_bpe_aug | cnn_lstm | bpe (vocab 4000, max_len 59) | 586369 | strength 0.3, copies 1 | embedding_dim=128, filters=64, kernel_size=5, pool_size=2, lstm_units=64, dropout=0.4, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
