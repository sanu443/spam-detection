**Hyperparameters per variant (run sweep-20261214-202548)**

| Variant | Kind | Tokenizer | Trainable params | Augmentation | Hyperparameters |
|---|---|---|---|---|---|
| cnn_lstm_small | cnn_lstm | word (vocab 5000, max_len 33) | 334,657 | none | embedding_dim=64, filters=32, kernel_size=3, pool_size=2, lstm_units=32, dropout=0.3, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
| cnn_lstm_medium | cnn_lstm | word (vocab 5000, max_len 33) | 714,369 | none | embedding_dim=128, filters=64, kernel_size=5, pool_size=2, lstm_units=64, dropout=0.4, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
| cnn_lstm_large | cnn_lstm | word (vocab 5000, max_len 33) | 1,641,729 | none | embedding_dim=256, filters=128, kernel_size=7, pool_size=2, lstm_units=128, dropout=0.5, learning_rate=0.001, batch_size=32, epochs=20, patience=3, class_weighted=True |
