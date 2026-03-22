from decimal import Decimal, ROUND_HALF_UP



def normalize_price(value: float | None, digits: int | None) -> float | None:
    if value is None:
        return None
    if digits is None:
        return float(value)
    quantizer = Decimal("1").scaleb(-digits)
    return float(Decimal(str(value)).quantize(quantizer, rounding=ROUND_HALF_UP))



def normalize_volume(value: float | None, step: float | None) -> float | None:
    if value is None or step in (None, 0):
        return value
    step_decimal = Decimal(str(step))
    normalized = (Decimal(str(value)) / step_decimal).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return float(normalized * step_decimal)
