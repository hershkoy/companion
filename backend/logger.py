import logging
import sys
from typing import Optional

def get_logger(name: Optional[str] = None) -> logging.Logger:
    base_logger_name = 'main-logger'
    logger_name = f"{base_logger_name}.{name}" if name else base_logger_name
    logger = logging.getLogger(logger_name)
    if not getattr(logger, '_is_configured', False):
        logger.setLevel(logging.INFO)
        # Console handler
        console_handler = logging.StreamHandler(sys.stdout)
        console_handler.setLevel(logging.INFO)
        console_format = logging.Formatter('\n%(asctime)s [%(levelname)s] %(message)s')
        console_handler.setFormatter(console_format)
        # File handler
        file_handler = logging.FileHandler('kokoro.log', encoding='utf-8')
        file_handler.setLevel(logging.DEBUG)
        file_format = logging.Formatter('%(asctime)s [%(levelname)s] [%(name)s.%(funcName)s:%(lineno)d] %(message)s')
        file_handler.setFormatter(file_format)
        # Add handlers if not already present
        if not logger.hasHandlers():
            logger.addHandler(console_handler)
            logger.addHandler(file_handler)
        logger._is_configured = True
    return logger 